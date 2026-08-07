from fastapi import FastAPI, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .database import Base, engine, get_db
from .models import Product

Base.metadata.create_all(bind=engine)

app = FastAPI(title="Product Service", version="1.0.0")


class ProductCreate(BaseModel):
    name: str
    description: str | None = None
    price: float
    stock: int = 0


class ProductOut(ProductCreate):
    id: str

    class Config:
        orm_mode = True


class StockAdjust(BaseModel):
    quantity: int  # negative to decrement


@app.get("/health")
def health():
    return {"status": "healthy", "service": "product-service"}


@app.get("/ready")
def ready(db: Session = Depends(get_db)):
    db.execute("SELECT 1")
    return {"status": "ready"}


@app.post("/products", response_model=ProductOut, status_code=201)
def create_product(payload: ProductCreate, db: Session = Depends(get_db)):
    product = Product(**payload.dict())
    db.add(product)
    db.commit()
    db.refresh(product)
    return ProductOut(id=str(product.id), **payload.dict())


@app.get("/products", response_model=list[ProductOut])
def list_products(db: Session = Depends(get_db)):
    products = db.query(Product).all()
    return [
        ProductOut(
            id=str(p.id), name=p.name, description=p.description,
            price=float(p.price), stock=p.stock,
        )
        for p in products
    ]


@app.get("/products/{product_id}", response_model=ProductOut)
def get_product(product_id: str, db: Session = Depends(get_db)):
    p = db.query(Product).filter(Product.id == product_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")
    return ProductOut(id=str(p.id), name=p.name, description=p.description,
                       price=float(p.price), stock=p.stock)


@app.post("/products/{product_id}/adjust-stock", response_model=ProductOut)
def adjust_stock(product_id: str, payload: StockAdjust, db: Session = Depends(get_db)):
    p = db.query(Product).filter(Product.id == product_id).first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")
    if p.stock + payload.quantity < 0:
        raise HTTPException(status_code=400, detail="Insufficient stock")
    p.stock += payload.quantity
    db.commit()
    db.refresh(p)
    return ProductOut(id=str(p.id), name=p.name, description=p.description,
                       price=float(p.price), stock=p.stock)
