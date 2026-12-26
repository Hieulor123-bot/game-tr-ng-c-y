(function BloomTelegramOtpLogin(){
  "use strict";
  if (window.__BLOOM_TG_LOGIN_FIXED) return;
  window.__BLOOM_TG_LOGIN_FIXED = true;

  const TOKEN_KEY = "bloomAuthToken";
  const UID_KEY = "bloom_telegram_id";
  const memoryStorage = new Map();
  const ERROR_MESSAGES = {
    INVALID_TELEGRAM_ID: "UID Telegram không hợp lệ.",
    TELEGRAM_SEND_FAILED: "Bot chưa gửi được mã. Hãy mở bot, bấm /start rồi thử lại.",
    BOT_TOKEN_MISSING: "Bot đang chưa được cấu hình trên máy chủ.",
    OTP_RATE_LIMIT: "Bạn thao tác quá nhanh. Chờ một lát rồi thử lại.",
    OTP_NOT_FOUND: "Chưa có mã xác thực hoặc mã đã bị xóa.",
    OTP_EXPIRED: "Mã đã hết hạn. Hãy gửi mã mới.",
    OTP_WRONG: "Mã xác thực không đúng.",
    OTP_TOO_MANY_ATTEMPTS: "Nhập sai quá nhiều lần. Hãy gửi lại mã mới.",
    REQUEST_TIMEOUT: "Máy chủ phản hồi quá chậm. Hãy thử lại.",
    NETWORK_ERROR: "Không kết nối được máy chủ Bloom Garden."
  };

  function readStorage(key){
    try {
      const value = window.localStorage?.getItem(key);
      if (value !== null && value !== undefined) {
        memoryStorage.set(key, String(value));
        return String(value);
      }
    } catch { /* blocked localStorage */ }

    try {
      const value = window.sessionStorage?.getItem(key);
      if (value !== null && value !== undefined) {
        memoryStorage.set(key, String(value));
        return String(value);
      }
    } catch { /* blocked sessionStorage */ }

    return memoryStorage.get(key) || "";
  }

  function writeStorage(key, value){
    const normalized = String(value ?? "");
    memoryStorage.set(key, normalized);
    try { window.localStorage?.setItem(key, normalized); } catch { /* memory fallback */ }
    try { window.sessionStorage?.setItem(key, normalized); } catch { /* memory fallback */ }
  }

  function removeStorage(key){
    memoryStorage.delete(key);
    try { window.localStorage?.removeItem(key); } catch { /* no-op */ }
    try { window.sessionStorage?.removeItem(key); } catch { /* no-op */ }
  }

  function getToken(){ return readStorage(TOKEN_KEY); }

  function setAuth(result){
    const token = String(result?.token || "");
    const uid = String(result?.telegramId || result?.userId || result?.user?.telegramId || "").replace(/[^\d]/g, "");
    if (!token) throw new Error("Server không trả token đăng nhập.");
    writeStorage(TOKEN_KEY, token);
    if (uid) {
      writeStorage(UID_KEY, uid);
      writeStorage("telegramId", uid);
    }
    window.BLOOM_AUTH_TOKEN = token;
    window.dispatchEvent(new CustomEvent("bloom-auth-success", { detail: { token, uid, user: result.user || null } }));
  }

  async function post(path, body, timeoutMs = 12000){
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Accept": "application/json" },
        body: JSON.stringify(body || {}),
        signal: controller.signal
      });
      const contentType = response.headers.get("content-type") || "";
      const data = contentType.includes("application/json")
        ? await response.json().catch(() => ({}))
        : { message: await response.text().catch(() => "") };
      const code = String(data.error || `HTTP_${response.status}`);
      if (!response.ok || data.ok === false) {
        const error = new Error(ERROR_MESSAGES[code] || data.message || code || "Lỗi hệ thống.");
        error.code = code;
        throw error;
      }
      return data;
    } catch (error) {
      if (error?.name === "AbortError") {
        const timeoutError = new Error(ERROR_MESSAGES.REQUEST_TIMEOUT);
        timeoutError.code = "REQUEST_TIMEOUT";
        throw timeoutError;
      }
      if (error?.code) throw error;
      const networkError = new Error(ERROR_MESSAGES.NETWORK_ERROR);
      networkError.code = "NETWORK_ERROR";
      throw networkError;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function createElement(tag, className, text){
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function showLogin(){
    const existing = document.getElementById("bloomTgLoginFixed");
    if (existing) {
      existing.hidden = false;
      existing.querySelector("input")?.focus();
      return;
    }

    const overlay = createElement("section", "bloomAuthOverlay");
    overlay.id = "bloomTgLoginFixed";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", "Đăng nhập Bloom Garden");

    const card = createElement("div", "bloomAuthCard");
    const mark = createElement("div", "bloomAuthMark", "");
    mark.dataset.uiIcon="seed";
    const title = createElement("h1", "bloomAuthTitle", "Bloom Garden");
    const desc = createElement("p", "bloomAuthDescription", "Nhập UID Telegram. Bot sẽ gửi mã xác thực 6 số, hiệu lực 5 phút.");

    const uidLabel = createElement("label", "bloomAuthLabel", "UID Telegram");
    const uidInput = createElement("input", "bloomAuthInput");
    uidInput.inputMode = "numeric";
    uidInput.autocomplete = "username";
    uidInput.placeholder = "Ví dụ: 8234371818";
    uidInput.value = readStorage(UID_KEY);
    uidLabel.appendChild(uidInput);

    const codeLabel = createElement("label", "bloomAuthLabel bloomAuthCodeLabel", "Mã xác thực 6 số");
    const codeInput = createElement("input", "bloomAuthInput");
    codeInput.inputMode = "numeric";
    codeInput.autocomplete = "one-time-code";
    codeInput.placeholder = "000000";
    codeInput.maxLength = 6;
    codeLabel.appendChild(codeInput);
    codeLabel.hidden = true;

    const status = createElement("div", "bloomAuthStatus");
    status.setAttribute("aria-live", "polite");

    const sendBtn = createElement("button", "bloomAuthButton bloomAuthPrimary", "Gửi mã xác thực");
    sendBtn.type = "button";
    const verifyBtn = createElement("button", "bloomAuthButton bloomAuthSecondary", "Xác thực vào game");
    verifyBtn.type = "button";
    verifyBtn.hidden = true;

    const note = createElement("p", "bloomAuthNote", "Chưa nhận được mã? Hãy mở bot và bấm /start trước rồi gửi lại.");

    function setStatus(message, type = "info"){
      status.textContent = message || "";
      status.dataset.type = type;
    }

    async function requestCode(){
      const uid = uidInput.value.replace(/[^\d]/g, "");
      uidInput.value = uid;
      if (uid.length < 5) {
        setStatus(ERROR_MESSAGES.INVALID_TELEGRAM_ID, "error");
        uidInput.focus();
        return;
      }
      sendBtn.disabled = true;
      verifyBtn.disabled = true;
      sendBtn.textContent = "Đang gửi mã...";
      setStatus("Đang liên hệ bot Telegram...", "loading");
      try {
        await post("/api/otp/request", { telegramId: uid });
        writeStorage(UID_KEY, uid);
        codeLabel.hidden = false;
        verifyBtn.hidden = false;
        setStatus("Đã gửi mã về bot Telegram.", "success");
        codeInput.focus();
      } catch (error) {
        setStatus(error.message, "error");
      } finally {
        sendBtn.disabled = false;
        verifyBtn.disabled = false;
        sendBtn.textContent = codeLabel.hidden ? "Gửi mã xác thực" : "Gửi lại mã";
      }
    }

    async function verifyCode(){
      const uid = uidInput.value.replace(/[^\d]/g, "");
      const code = codeInput.value.replace(/[^\d]/g, "");
      codeInput.value = code;
      if (uid.length < 5 || code.length !== 6) {
        setStatus("Kiểm tra lại UID và mã 6 số.", "error");
        return;
      }
      verifyBtn.disabled = true;
      sendBtn.disabled = true;
      verifyBtn.textContent = "Đang xác thực...";
      setStatus("Đang kiểm tra mã...", "loading");
      try {
        const result = await post("/api/otp/verify", { telegramId: uid, code });
        setAuth(result);
        setStatus("Đăng nhập thành công. Đang vào vườn...", "success");
        overlay.remove();
      } catch (error) {
        setStatus(error.message, "error");
      } finally {
        verifyBtn.disabled = false;
        sendBtn.disabled = false;
        verifyBtn.textContent = "Xác thực vào game";
      }
    }

    sendBtn.addEventListener("click", requestCode);
    verifyBtn.addEventListener("click", verifyCode);
    uidInput.addEventListener("keydown", event => { if (event.key === "Enter") requestCode(); });
    codeInput.addEventListener("keydown", event => { if (event.key === "Enter") verifyCode(); });

    card.append(mark, title, desc, uidLabel, codeLabel, status, sendBtn, verifyBtn, note);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    uidInput.focus();
  }

  window.BloomAuth = {
    getToken,
    setAuth,
    logout(){
      removeStorage(TOKEN_KEY);
      removeStorage(UID_KEY);
      removeStorage("telegramId");
      window.BLOOM_AUTH_TOKEN = "";
      location.reload();
    },
    showLogin
  };

  function boot(){
    const token = getToken();
    window.BLOOM_AUTH_TOKEN = token;
    const telegramInitData = window.Telegram?.WebApp?.initData || "";
    if (!token && !telegramInitData) showLogin();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot, { once: true });
  else boot();
})();
