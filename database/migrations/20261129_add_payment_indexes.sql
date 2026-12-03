ALTER TABLE payments
  ADD INDEX idx_payments_order_gateway_status
    (order_id, payment_gateway, payment_status),
  ADD INDEX idx_payments_transaction_id
    (transaction_id);
