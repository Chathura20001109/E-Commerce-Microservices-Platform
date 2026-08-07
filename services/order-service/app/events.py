import json
import os
import logging

import pika

logger = logging.getLogger(__name__)

RABBITMQ_URL = os.getenv("RABBITMQ_URL", "amqp://guest:guest@rabbitmq:5672/")
EXCHANGE_NAME = "order_events"


def publish_event(event_type: str, payload: dict):
    """Publish an event to RabbitMQ. Failures are logged, not fatal,
    so order creation never hard-fails due to the message broker being down."""
    try:
        params = pika.URLParameters(RABBITMQ_URL)
        connection = pika.BlockingConnection(params)
        channel = connection.channel()
        channel.exchange_declare(exchange=EXCHANGE_NAME, exchange_type="topic", durable=True)

        message = json.dumps({"event_type": event_type, "data": payload})
        channel.basic_publish(
            exchange=EXCHANGE_NAME,
            routing_key=f"order.{event_type}",
            body=message,
            properties=pika.BasicProperties(delivery_mode=2, content_type="application/json"),
        )
        connection.close()
    except Exception as exc:  # noqa: BLE001
        logger.warning("Failed to publish event %s: %s", event_type, exc)
