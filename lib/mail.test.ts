import test from "node:test";
import assert from "node:assert/strict";
import {
  renderOrderConfirmationEmail,
  renderAdminOrderNotificationEmail,
  getAdminEmails,
} from "./mail";

test("getAdminEmails returns array of trimmed non-empty admin emails", () => {
  const emails = getAdminEmails();
  assert.ok(Array.isArray(emails));
  assert.ok(emails.length > 0);
  assert.ok(emails.includes("info@keylanka.lk"));
});

test("renderOrderConfirmationEmail renders order details and customer greeting", () => {
  const html = renderOrderConfirmationEmail({
    name: "John Doe",
    orderNumber: "KL-000042",
    orderId: 42,
    items: [
      { name: "Smart Key Shell", quantity: 2, price: "1500" },
      { name: "Key Blade", quantity: 1, price: "500" },
    ],
    total: "3500",
    shippingAddress: "123 Main St, Colombo",
  });

  assert.ok(html.includes("KL-000042"));
  assert.ok(html.includes("John Doe"));
  assert.ok(html.includes("Smart Key Shell"));
  assert.ok(html.includes("Key Blade"));
  assert.ok(html.includes("123 Main St, Colombo"));
  assert.ok(html.includes("Rs."));
});

test("renderAdminOrderNotificationEmail renders admin alert with customer contact and dashboard link", () => {
  const html = renderAdminOrderNotificationEmail({
    orderNumber: "KL-000042",
    orderId: 42,
    customerName: "Jane Doe",
    customerEmail: "jane@example.com",
    customerPhone: "0771234567",
    paymentMethod: "OnePay",
    paymentStatus: "paid",
    items: [
      { name: "Toyota Remote", quantity: 1, price: "4500" },
    ],
    total: "4500",
    shippingCost: "350",
    shippingAddress: "45 Galle Road, Kalutara",
  });

  assert.ok(html.includes("KL-000042"));
  assert.ok(html.includes("Jane Doe"));
  assert.ok(html.includes("jane@example.com"));
  assert.ok(html.includes("0771234567"));
  assert.ok(html.includes("PAID (OnePay)"));
  assert.ok(html.includes("Toyota Remote"));
  assert.ok(html.includes("/admin/orders/42"));
});

