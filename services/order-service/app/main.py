import os

import httpx
from fastapi import FastAPI, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import Order
from .events import publish_event

USER_SERVICE_URL = os.getenv("USER_SERVICE_URL", "http://user-service:8000")
PRODUCT_SERVICE_URL = os.getenv("PRODUCT_SERVICE_URL", "http://product-service:8000")

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Order Service", version="1.0.0")


class OrderCreate(BaseModel):
    user_id: str
    product_id: str
    quantity: int


class OrderOut(BaseModel):
    id: str
    user_id: str
    product_id: str
    quantity: int
    total_price: float
    status: str

    class Config:
        orm_mode = True


@app.get("/health")
def health():
    return {"status": "healthy", "service": "order-service"}


@app.get("/ready")
def ready(db: Session = Depends(get_db)):
    db.execute("SELECT 1")
    return {"status": "ready"}


@app.post("/orders", response_model=OrderOut, status_code=201)
def create_order(payload: OrderCreate, db: Session = Depends(get_db)):
    # 1. Validate user exists (calls user-service)
    with httpx.Client(timeout=5.0) as client:
        user_resp = client.get(f"{USER_SERVICE_URL}/users/{payload.user_id}")
        if user_resp.status_code != 200:
            raise HTTPException(status_code=404, detail="User not found")

        # 2. Check product & stock (calls product-service)
        product_resp = client.get(f"{PRODUCT_SERVICE_URL}/products/{payload.product_id}")
        if product_resp.status_code != 200:
            raise HTTPException(status_code=404, detail="Product not found")
        product = product_resp.json()

        if product["stock"] < payload.quantity:
            raise HTTPException(status_code=400, detail="Insufficient stock")

        # 3. Reserve stock
        adjust_resp = client.post(
            f"{PRODUCT_SERVICE_URL}/products/{payload.product_id}/adjust-stock",
            json={"quantity": -payload.quantity},
        )
        if adjust_resp.status_code != 200:
            raise HTTPException(status_code=409, detail="Could not reserve stock")

    # 4. Create order record
    order = Order(
        user_id=payload.user_id,
        product_id=payload.product_id,
        quantity=payload.quantity,
        total_price=product["price"] * payload.quantity,
        status="confirmed",
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    # 5. Publish event for notification-service (async, best-effort)
    publish_event("created", {
        "order_id": str(order.id),
        "user_id": order.user_id,
        "total_price": float(order.total_price),
    })

    return OrderOut(
        id=str(order.id), user_id=order.user_id, product_id=order.product_id,
        quantity=order.quantity, total_price=float(order.total_price), status=order.status,
    )


@app.get("/orders/{order_id}", response_model=OrderOut)
def get_order(order_id: str, db: Session = Depends(get_db)):
    order = db.query(Order).filter(Order.id == order_id).first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")
    return OrderOut(
        id=str(order.id), user_id=order.user_id, product_id=order.product_id,
        quantity=order.quantity, total_price=float(order.total_price), status=order.status,
    )


@app.get("/orders", response_model=list[OrderOut])
def list_orders(db: Session = Depends(get_db)):
    orders = db.query(Order).all()
    return [
        OrderOut(id=str(o.id), user_id=o.user_id, product_id=o.product_id,
                  quantity=o.quantity, total_price=float(o.total_price), status=o.status)
        for o in orders
    ]
