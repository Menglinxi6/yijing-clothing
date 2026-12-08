(() => {
  const { getAdmin, setAdmin, api } = window.AdminAPI;
  const form = document.getElementById("login-form");
  const phoneInput = document.getElementById("phone");
  const codeInput = document.getElementById("code");
  const sendBtn = document.getElementById("send-code");
  const codeHint = document.getElementById("code-hint");
  const errorEl = document.getElementById("error");
  const submitBtn = document.getElementById("submit");
  const PHONE_RE = /^1[3-9]\d{9}$/;
  let coolTimer = null;
  let coolLeft = 0;

  const cached = getAdmin();
  if (cached?.id && cached?.can_admin) {
    location.replace("./app.html");
  }

  phoneInput.addEventListener("input", () => {
    phoneInput.value = phoneInput.value.replace(/\D/g, "").slice(0, 11);
  });
  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
  });

  function showError(msg) {
    errorEl.hidden = false;
    errorEl.textContent = msg;
  }

  function startCooldown(seconds) {
    coolLeft = seconds;
    sendBtn.disabled = true;
    sendBtn.textContent = `${coolLeft}s`;
    clearInterval(coolTimer);
    coolTimer = setInterval(() => {
      coolLeft -= 1;
      if (coolLeft <= 0) {
        clearInterval(coolTimer);
        sendBtn.disabled = false;
        sendBtn.textContent = "获取验证码";
        return;
      }
      sendBtn.textContent = `${coolLeft}s`;
    }, 1000);
  }

  sendBtn.addEventListener("click", async () => {
    errorEl.hidden = true;
    const phone = phoneInput.value.trim();
    if (!PHONE_RE.test(phone)) {
      showError("请输入正确的11位手机号");
      return;
    }
    sendBtn.disabled = true;
    sendBtn.textContent = "发送中…";
    try {
      const data = await api("/api/auth/send-code", {
        method: "POST",
        body: { phone, scene: "admin" },
      });
      startCooldown(60);
      if (data?.demo_code) {
        codeHint.hidden = false;
        codeHint.textContent = `演示验证码：${data.demo_code}（未配置阿里云短信）`;
        codeInput.value = String(data.demo_code);
      } else {
        codeHint.hidden = false;
        codeHint.textContent = "验证码已发到手机";
      }
    } catch (err) {
      showError(err.message || "发送失败");
      sendBtn.disabled = false;
      sendBtn.textContent = "获取验证码";
    }
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const phone = phoneInput.value.trim();
    const code = codeInput.value.trim();
    if (!PHONE_RE.test(phone)) {
      showError("请输入正确的11位手机号");
      return;
    }
    if (!/^\d{6}$/.test(code)) {
      showError("请输入6位验证码");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "登录中…";
    try {
      const user = await api("/api/auth/admin-login", {
        method: "POST",
        body: { phone, code },
      });
      setAdmin(user);
      location.href = "./app.html";
    } catch (err) {
      showError(err.message || "登录失败");
      submitBtn.disabled = false;
      submitBtn.textContent = "登录后台";
    }
  });
})();
