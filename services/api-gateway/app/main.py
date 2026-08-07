import os

import httpx
from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

USER_SERVICE_URL = os.getenv("USER_SERVICE_URL", "http://user-service:8000")
PRODUCT_SERVICE_URL = os.getenv("PRODUCT_SERVICE_URL", "http://product-service:8000")
ORDER_SERVICE_URL = os.getenv("ORDER_SERVICE_URL", "http://order-service:8000")

ROUTES = {
    "users": USER_SERVICE_URL,
    "token": USER_SERVICE_URL,
    "verify": USER_SERVICE_URL,
    "products": PRODUCT_SERVICE_URL,
    "orders": ORDER_SERVICE_URL,
}

app = FastAPI(title="API Gateway", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
def health():
    return {"status": "healthy", "service": "api-gateway"}


@app.get("/ready")
async def ready():
    # Aggregate readiness of all downstream services
    results = {}
    async with httpx.AsyncClient(timeout=3.0) as client:
        for name, base_url in {
            "user-service": USER_SERVICE_URL,
            "product-service": PRODUCT_SERVICE_URL,
            "order-service": ORDER_SERVICE_URL,
        }.items():
            try:
                resp = await client.get(f"{base_url}/health")
                results[name] = resp.status_code == 200
            except Exception:  # noqa: BLE001
                results[name] = False
    healthy = all(results.values())
    status_code = 200 if healthy else 503
    return JSONResponse(status_code=status_code, content={"services": results})


@app.api_route("/{prefix}/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
async def gateway(prefix: str, path: str, request: Request):
    target_base = ROUTES.get(prefix)
    if not target_base:
        return JSONResponse(status_code=404, content={"detail": "Unknown route"})

    url = f"{target_base}/{prefix}/{path}"
    body = await request.body()

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.request(
            method=request.method,
            url=url,
            content=body,
            headers={k: v for k, v in request.headers.items() if k.lower() != "host"},
            params=request.query_params,
        )

    return Response(content=resp.content, status_code=resp.status_code,
                     media_type=resp.headers.get("content-type"))


@app.api_route("/{prefix}", methods=["GET", "POST"])
async def gateway_root(prefix: str, request: Request):
    target_base = ROUTES.get(prefix)
    if not target_base:
        return JSONResponse(status_code=404, content={"detail": "Unknown route"})

    url = f"{target_base}/{prefix}"
    body = await request.body()

    async with httpx.AsyncClient(timeout=10.0) as client:
        resp = await client.request(
            method=request.method,
            url=url,
            content=body,
            headers={k: v for k, v in request.headers.items() if k.lower() != "host"},
            params=request.query_params,
        )

    return Response(content=resp.content, status_code=resp.status_code,
                     media_type=resp.headers.get("content-type"))
