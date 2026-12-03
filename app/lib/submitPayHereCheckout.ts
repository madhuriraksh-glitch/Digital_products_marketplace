type PayHereCheckoutResponse = {
  checkout_url?: unknown;
  fields?: unknown;
};

export function submitPayHereCheckout(value: PayHereCheckoutResponse) {
  if (
    typeof value.checkout_url !== "string" ||
    typeof value.fields !== "object" ||
    value.fields === null ||
    Array.isArray(value.fields)
  ) {
    throw new Error("The payment checkout details are invalid.");
  }

  const checkoutUrl = new URL(value.checkout_url);
  if (
    checkoutUrl.origin !== "https://sandbox.payhere.lk" ||
    checkoutUrl.pathname !== "/pay/checkout"
  ) {
    throw new Error("The payment checkout destination is invalid.");
  }

  const fields = value.fields as Record<string, unknown>;
  const form = document.createElement("form");
  form.method = "POST";
  form.action = checkoutUrl.toString();
  form.hidden = true;

  for (const [name, fieldValue] of Object.entries(fields)) {
    if (typeof fieldValue !== "string") {
      throw new Error("The payment checkout details are invalid.");
    }

    const input = document.createElement("input");
    input.type = "hidden";
    input.name = name;
    input.value = fieldValue;
    form.appendChild(input);
  }

  if (
    !fields.merchant_id ||
    !fields.order_id ||
    !fields.amount ||
    !fields.currency ||
    !fields.hash
  ) {
    throw new Error("The payment checkout details are incomplete.");
  }

  document.body.appendChild(form);
  form.submit();
}
