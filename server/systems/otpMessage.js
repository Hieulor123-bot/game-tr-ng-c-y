"use strict";

function normalizeOtpCode(value) {
  const code = String(value ?? "").replace(/[^0-9]/g, "");
  if (!/^\d{6}$/.test(code)) throw new Error("INVALID_OTP_CODE");
  return code;
}

function buildOtpTelegramMessage(value) {
  const code = normalizeOtpCode(value);
  return {
    text: [
      "🔐 <b>Mã xác thực Bloom Garden</b>",
      "",
      `Mã của bạn là: <code>${code}</code>`,
      "Hiệu lực: <b>5 phút</b>",
      "",
      "Chạm nút bên dưới để sao chép mã.",
      "Không gửi mã này cho người khác."
    ].join("\n"),
    options: {
      reply_markup: {
        inline_keyboard: [[
          { text: "📋 SAO CHÉP MÃ", copy_text: { text: code } }
        ]]
      }
    }
  };
}

module.exports = { buildOtpTelegramMessage, normalizeOtpCode };
