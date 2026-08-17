import Stripe from "stripe";

function parseAmount(amount) {
  const n = Number(String(amount ?? "").replace(/,/g, "").trim());
  return Number.isFinite(n) ? n : NaN;
}

function stripeErrorMessage(err) {
  if (!err) return "فشل Stripe";
  const raw = err?.raw?.message ?? err?.message ?? String(err);
  if (/currency/i.test(raw) && /sar/i.test(raw)) {
    return `${raw} — فعّلي SAR من Stripe Dashboard أو عيّني STRIPE_CURRENCY=usd للتجربة`;
  }
  if (/api key/i.test(raw) || /invalid/i.test(raw)) {
    return `${raw} — تأكدي من STRIPE_SECRET_KEY (sk_test_...) في ملف .env`;
  }
  return raw;
}

const MIN_UNIT_BY_CURRENCY = {
  sar: 200,
  usd: 50,
  aed: 200,
};

function minAmountHint(currency) {
  const c = currency.toLowerCase();
  const units = MIN_UNIT_BY_CURRENCY[c] ?? 50;
  const major = units / 100;
  return `الحد الأدنى للمبلغ حوالي ${major} ${c.toUpperCase()}`;
}

async function createCheckoutSession(stripe, { tripId, amount, currency, description, driverId, successUrl, cancelUrl }) {
  const unitAmount = Math.round(amount * 100);
  const minUnits = MIN_UNIT_BY_CURRENCY[currency] ?? 50;
  if (unitAmount < minUnits) {
    const err = new Error(minAmountHint(currency));
    err.statusCode = 400;
    throw err;
  }

  const productData = {
    name: description || `Trip #${tripId}`,
  };

  return stripe.checkout.sessions.create({
    mode: "payment",
    line_items: [
      {
        price_data: {
          currency,
          unit_amount: unitAmount,
          product_data: productData,
        },
        quantity: 1,
      },
    ],
    success_url: successUrl,
    cancel_url: cancelUrl,
    metadata: {
      trip_id: String(tripId),
      ...(driverId ? { driver_id: String(driverId) } : {}),
    },
  });
}

/**
 * POST /api/stripe/create-checkout-link
 * body: { trip_id, amount, currency?, description?, driver_id? }
 */
export function registerStripeRoutes(app) {
  app.get("/api/stripe/health", (_req, res) => {
    const key = process.env.STRIPE_SECRET_KEY?.trim();
    res.json({
      ok: Boolean(key),
      configured: Boolean(key),
      currency: process.env.STRIPE_CURRENCY ?? "sar",
    });
  });

  app.post("/api/stripe/create-checkout-link", async (req, res) => {
    const secret = process.env.STRIPE_SECRET_KEY?.trim();
    if (!secret) {
      return res.status(503).json({
        status: false,
        message: "Stripe غير مهيأ — شغّلي npm run dev:admin-api وأضيفي STRIPE_SECRET_KEY في .env",
      });
    }
    if (!/^sk_(test|live)_/.test(secret)) {
      return res.status(503).json({
        status: false,
        message: "STRIPE_SECRET_KEY غير صالح — استخدمي Secret key من Stripe (يبدأ بـ sk_test_ أو sk_live_)",
      });
    }

    const body = req.body ?? {};
    const tripId = body.trip_id ?? body.tripId;
    const amount = parseAmount(body.amount);
    const currency = String(body.currency ?? process.env.STRIPE_CURRENCY ?? "sar").toLowerCase();
    const driverId = body.driver_id ?? body.driverId ?? "";
    const description = String(body.description ?? body.note ?? "").trim();

    if (!tripId) {
      return res.status(400).json({ status: false, message: "معرّف الرحلة مطلوب" });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ status: false, message: "مبلغ الدفع غير صالح" });
    }

    const appBase = (process.env.STRIPE_PUBLIC_APP_URL ?? "http://localhost:5173").replace(/\/$/, "");
    const successUrl =
      process.env.STRIPE_SUCCESS_URL
      ?? `${appBase}/react/?stripe=success&trip_id=${encodeURIComponent(String(tripId))}`;
    const cancelUrl =
      process.env.STRIPE_CANCEL_URL
      ?? `${appBase}/react/?stripe=cancel&trip_id=${encodeURIComponent(String(tripId))}`;

    const stripe = new Stripe(secret);
    const payload = {
      tripId,
      amount,
      currency,
      description,
      driverId,
      successUrl,
      cancelUrl,
    };

    try {
      let session;
      try {
        session = await createCheckoutSession(stripe, payload);
      } catch (firstErr) {
        const fallback = String(process.env.STRIPE_FALLBACK_CURRENCY ?? "").toLowerCase();
        if (
          fallback
          && fallback !== currency
          && /currency/i.test(String(firstErr?.message ?? ""))
        ) {
          session = await createCheckoutSession(stripe, { ...payload, currency: fallback });
        } else {
          throw firstErr;
        }
      }

      const link = session.url ?? "";
      if (!link) {
        return res.status(500).json({
          status: false,
          message: "Stripe لم يُرجع رابط Checkout",
        });
      }

      return res.json({
        status: true,
        link,
        payment_link: link,
        url: link,
        session_id: session.id,
        data: { link, payment_link: link, session_id: session.id },
      });
    } catch (err) {
      console.error("[stripe checkout]", err);
      const status = err?.statusCode === 400 ? 400 : 500;
      return res.status(status).json({
        status: false,
        message: stripeErrorMessage(err),
        code: err?.code ?? err?.type ?? null,
      });
    }
  });
}
