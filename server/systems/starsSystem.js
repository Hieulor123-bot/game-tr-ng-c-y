"use strict";
const { withDBLock } = require("./db");
const { ensureUserState, clampCurrency } = require("./user");
const { makeId } = require("./ids");

const attachedBots = new WeakSet();

function findInvoice(db, payload) {
  return (db.starInvoices || []).find(invoice => String(invoice.payload) === String(payload));
}

async function validatePreCheckout(query) {
  return withDBLock(async db => {
    const invoice = findInvoice(db, query.invoice_payload);
    if (!invoice) return { ok: false, error: "INVOICE_NOT_FOUND" };
    if (invoice.status === "paid") return { ok: false, error: "INVOICE_ALREADY_PAID" };
    if (!["created", "precheckout_ok"].includes(invoice.status)) return { ok: false, error: "INVOICE_NOT_PAYABLE" };
    if (Date.now() > Number(invoice.expiresAt || 0)) return { ok: false, error: "INVOICE_EXPIRED" };
    if (String(query.currency) !== "XTR") return { ok: false, error: "INVALID_CURRENCY" };
    if (Number(query.total_amount) !== Number(invoice.stars)) return { ok: false, error: "INVALID_AMOUNT" };
    if (String(query.from?.id || "") !== String(invoice.telegramId || invoice.userId)) {
      return { ok: false, error: "INVOICE_USER_MISMATCH" };
    }
    invoice.preCheckoutAt = Date.now();
    invoice.preCheckoutQueryId = String(query.id || "");
    invoice.status = "precheckout_ok";
    return { ok: true, invoice };
  });
}

async function processSuccessfulPayment({ fromId, payment }) {
  const chargeId = String(payment?.telegram_payment_charge_id || "").trim();
  const payload = String(payment?.invoice_payload || "").trim();
  if (!chargeId || !payload) return { ok: false, error: "INVALID_PAYMENT_DATA" };

  return withDBLock(async db => {
    db.processedPayments = db.processedPayments || {};
    if (db.processedPayments[chargeId]) {
      return { ok: true, duplicate: true, ...db.processedPayments[chargeId] };
    }

    const invoice = findInvoice(db, payload);
    if (!invoice) return { ok: false, error: "INVOICE_NOT_FOUND" };
    if (String(payment.currency) !== "XTR") return { ok: false, error: "INVALID_CURRENCY" };
    if (Number(payment.total_amount) !== Number(invoice.stars)) return { ok: false, error: "INVALID_AMOUNT" };
    if (String(fromId || "") !== String(invoice.telegramId || invoice.userId)) {
      return { ok: false, error: "INVOICE_USER_MISMATCH" };
    }

    const user = db.users[invoice.userId];
    if (!user) return { ok: false, error: "USER_NOT_FOUND" };
    ensureUserState(user);

    if (invoice.status === "paid") {
      const existing = {
        userId: user.id,
        invoiceId: invoice.id,
        gemsAdded: 0,
        paidGems: user.paidGems,
        processedAt: Number(invoice.paidAt || Date.now())
      };
      db.processedPayments[chargeId] = existing;
      return { ok: true, duplicate: true, ...existing };
    }
    if (!["created", "precheckout_ok"].includes(invoice.status)) {
      return { ok: false, error: "INVOICE_NOT_PAYABLE" };
    }

    const paidGemsBefore = user.paidGems;
    user.paidGems = clampCurrency("paidGems", user.paidGems + Number(invoice.gems || 0));
    invoice.status = "paid";
    invoice.paidAt = Date.now();
    invoice.telegramPaymentChargeId = chargeId;
    invoice.providerPaymentChargeId = String(payment.provider_payment_charge_id || "");

    const record = {
      userId: user.id,
      invoiceId: invoice.id,
      gemsAdded: user.paidGems - paidGemsBefore,
      paidGems: user.paidGems,
      processedAt: Date.now()
    };
    db.processedPayments[chargeId] = record;
    db.transactions.push({
      id: makeId("tx"),
      userId: user.id,
      type: "TELEGRAM_STARS_PAID",
      detail: {
        invoiceId: invoice.id,
        packId: invoice.packId,
        stars: invoice.stars,
        gems: invoice.gems,
        telegramPaymentChargeId: chargeId
      },
      createdAt: Date.now()
    });

    return { ok: true, ...record };
  });
}

// Reconcile only a verified bot update. No refund initiation or HTTP route.
async function reconcileRefund(payment) {
  return withDBLock(db=>{
    const id=String(payment?.telegram_payment_charge_id||'');
    const record=db.processedPayments[id];
    const invoice=findInvoice(db,payment?.invoice_payload);
    if(!id || !record || !invoice || invoice.id!==record.invoiceId ||
       invoice.telegramPaymentChargeId!==id || payment.currency!=="XTR" ||
       Number(payment.total_amount)!==Number(invoice.stars))return {ok:false,error:"REFUND_MISMATCH"};
    if(record.refundedAt)return {ok:true,duplicate:true};
    const user=db.users[record.userId];
    if(!user||invoice.status!=="paid")return {ok:false,error:"REFUND_STATE"};
    ensureUserState(user);
    const gems=Math.max(0,Number(record.gemsAdded)||0);
    const removed=Math.min(gems,user.paidGems);
    user.paidGems-=removed;
    record.refundedAt=invoice.refundedAt=Date.now();
    invoice.status="refunded";
    record.reviewGems=gems-removed;
    db.transactions.push({id:makeId("tx"),userId:user.id,type:"TELEGRAM_STARS_REFUNDED",
      detail:{invoiceId:invoice.id,removed,reviewGems:record.reviewGems},createdAt:record.refundedAt});
    return {ok:true,removed,reviewGems:record.reviewGems};
  });
}

function attachStarsHandlers(bot) {
  if (!bot || attachedBots.has(bot)) return;
  attachedBots.add(bot);

  bot.on("pre_checkout_query", async query => {
    try {
      const result = {ok:false,error:"PAYMENTS_DISABLED"};
      await bot.answerPreCheckoutQuery(query.id, result.ok, result.ok ? undefined : {
        error_message: "Hóa đơn không hợp lệ hoặc đã hết hạn."
      });
    } catch (err) {
      console.error("STARS_PRECHECKOUT_ERROR:", err);
      await bot.answerPreCheckoutQuery(query.id, false, { error_message: "Lỗi xác thực hóa đơn." }).catch(() => {});
    }
  });

  bot.on("message", async message => {
    if (message.refunded_payment) {
      try {
        const r=await reconcileRefund(message.refunded_payment);
        if(!r.ok||r.reviewGems)console.warn("REFUND_REVIEW_REQUIRED",r.error||r.reviewGems);
      } catch { console.error("REFUND_RECONCILIATION_FAILED"); }
      return;
    }
    if (!message.successful_payment) return;
    try {
      const result = await processSuccessfulPayment({
        fromId: message.from?.id,
        payment: message.successful_payment
      });
      if (result.ok && !result.duplicate) {
        await bot.sendMessage(message.chat.id, `✅ Đã cộng ${Number(result.gemsAdded).toLocaleString("vi-VN")} Gem vào Bloom Garden.`);
      } else if (!result.ok) {
        console.error("STARS_PAYMENT_REJECTED:", result);
      }
    } catch (err) {
      console.error("STARS_PAYMENT_ERROR:", err);
    }
  });
}

module.exports = { reconcileRefund, attachStarsHandlers, validatePreCheckout, processSuccessfulPayment };
