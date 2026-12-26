module.exports = {
  maxExchangePerDay: 20,
  maxExchangePerRequest: 5,

  minWithdrawVND: 52000,
  minWithdrawLevel: 10,
  minAccountAgeHours: 72,
  maxWithdrawPerDayVND: 500000,
  // Must divide the 52,000đ minimum; otherwise the old 5,000đ step rounded a
  // minimum withdrawal to 50,000đ and made the advertised minimum impossible.
  withdrawStepVND: 1000,
  withdrawProcessingEta: "24-72h",

  exchangeNeedAdTicket: true,
  adTicketPerExchange: 1,

  fees: {
    withdrawFeeRate: 0.03,
    minWithdrawFee: 1000
  },

  topup: {
    vndPerGem: 100,
    minTopupVND: 10000
  }
};
