module.exports = {
  coinPer001U: 3000000000,
  minWithdrawVND: 52000,

  getGameRate(realRate) {
    if (realRate > 26500) return 26000;
    if (realRate >= 26000) return Math.round(realRate);
    if (realRate >= 25500) return 25500;
    return 25000;
  },

  getVndPer001U(realRate) {
    return Math.floor(this.getGameRate(realRate) / 100);
  }
};
