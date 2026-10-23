import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main() {
  const args = process.argv.slice(2);
  const orderArg = args.find((a) => a.startsWith("--order="));
  if (!orderArg) {
    console.error("Usage: tsx scripts/send-order-email.ts --order=<id> [--no-customer] [--no-admin]");
    process.exit(1);
  }

  const orderId = Number(orderArg.split("=")[1]);
  if (!Number.isSafeInteger(orderId) || orderId <= 0) {
    console.error("Invalid order ID");
    process.exit(1);
  }

  const sendCustomer = !args.includes("--no-customer");
  const sendAdmin = !args.includes("--no-admin");

  const { prisma } = await import("../lib/prisma");
  const { sendOrderEmails } = await import("../lib/mail");

  try {
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: {
        items: true,
        user: { select: { name: true, email: true, phone: true } },
      },
    });

    if (!order) {
      console.error(`Order #${orderId} not found`);
      process.exit(1);
    }

    if (!order.user) {
      console.error(`User for order #${orderId} not found`);
      process.exit(1);
    }

    console.log(`Sending email(s) for Order #${order.id}...`);
    console.log(`- Customer: ${order.user.name} <${order.user.email}>`);
    console.log(`- Status: ${order.paid ? "PAID" : "PENDING"}`);
    console.log(`- Amount: Rs. ${order.total}`);
    console.log(`- Send Customer: ${sendCustomer}, Send Admin: ${sendAdmin}`);

    const result = await sendOrderEmails({
      order,
      user: order.user,
      items: order.items,
      sendCustomer,
      sendAdmin,
    });

    console.log("Result:", result);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Failed to send order email:", err);
  process.exit(1);
});

