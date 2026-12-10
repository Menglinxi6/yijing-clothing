(() => {
  const form = document.getElementById("auth-form");
  const tabs = document.querySelector(".tabs");
  const tabButtons = document.querySelectorAll(".tabs__btn");
  const nameField = document.getElementById("name-field");
  const title = document.getElementById("form-title");
  const subtitle = document.getElementById("form-subtitle");
  const submitBtn = document.getElementById("submit-btn");
  const footer = document.getElementById("form-footer");
  const errorEl = document.getElementById("form-error");
  const nameInput = document.getElementById("name");
  const phoneInput = document.getElementById("phone");
  const codeInput = document.getElementById("code");
  const sendBtn = document.getElementById("send-code");
  const codeHint = document.getElementById("code-hint");

  const PHONE_RE = /^1[3-9]\d{9}$/;
  let mode = "login";
  let coolTimer = null;
  let coolLeft = 0;

  try {
    const cached = JSON.parse(localStorage.getItem("yijing_user") || "null");
    if (cached?.id) location.replace("/pages/home.html");
  } catch (_) {}

  const copy = {
    login: {
      title: "验证码登录",
      subtitle: "手机号 + 验证码，快速进入衣境",
      submit: "登录",
      footer:
        '还没有账户？ <button type="button" class="link link--btn" data-switch="register">立即注册</button>',
    },
    register: {
      title: "验证码注册",
      subtitle: "创建账户，开始整理衣橱",
      submit: "注册",
      footer:
        '已有账户？ <button type="button" class="link link--btn" data-switch="login">去登录</button>',
    },
  };

  function setMode(nextMode) {
    mode = nextMode;
    const isRegister = mode === "register";
    const text = copy[mode];

    tabs.dataset.active = mode;
    tabButtons.forEach((btn) => {
      const active = btn.dataset.mode === mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-selected", String(active));
    });

    nameField.classList.toggle("is-hidden", !isRegister);
    nameInput.required = isRegister;

    title.textContent = text.title;
    subtitle.textContent = text.subtitle;
    submitBtn.textContent = text.submit;
    footer.innerHTML = text.footer;
    clearError();
    codeHint.hidden = true;
  }

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = "";
  }

  function showError(message) {
    errorEl.hidden = false;
    errorEl.textContent = message;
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

  function validate() {
    const phone = phoneInput.value.trim();
    const code = codeInput.value.trim();
    const name = nameInput.value.trim();

    if (!PHONE_RE.test(phone)) {
      showError("请输入正确的11位手机号");
      phoneInput.focus();
      return false;
    }
    if (!/^\d{6}$/.test(code)) {
      showError("请输入6位验证码");
      codeInput.focus();
      return false;
    }
    if (mode === "register" && !name) {
      showError("请填写昵称");
      nameInput.focus();
      return false;
    }
    return true;
  }

  tabButtons.forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  });

  document.addEventListener("click", (event) => {
    const switchBtn = event.target.closest("[data-switch]");
    if (!switchBtn) return;
    setMode(switchBtn.dataset.switch);
  });

  phoneInput.addEventListener("input", () => {
    phoneInput.value = phoneInput.value.replace(/\D/g, "").slice(0, 11);
  });

  codeInput.addEventListener("input", () => {
    codeInput.value = codeInput.value.replace(/\D/g, "").slice(0, 6);
  });

  sendBtn.addEventListener("click", async () => {
    clearError();
    const phone = phoneInput.value.trim();
    if (!PHONE_RE.test(phone)) {
      showError("请输入正确的11位手机号");
      phoneInput.focus();
      return;
    }

    sendBtn.disabled = true;
    sendBtn.textContent = "发送中…";
    try {
      const res = await fetch("/api/auth/send-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone, scene: mode }),
      });
      const data = await res.json();
      if (data.code !== 0) throw new Error(data.message || "发送失败");

      startCooldown(60);
      if (data.data?.demo_code) {
        codeHint.hidden = false;
        codeHint.textContent = `演示验证码：${data.data.demo_code}（演示模式，未配置短信通道）`;
        codeInput.value = String(data.data.demo_code);
      } else {
        codeHint.hidden = false;
        codeHint.textContent = "验证码已发到手机，5分钟内有效";
      }
    } catch (err) {
      showError(err.message || "发送失败");
      sendBtn.disabled = false;
      sendBtn.textContent = "获取验证码";
    }
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearError();
    if (!validate()) return;

    submitBtn.disabled = true;
    submitBtn.textContent = mode === "login" ? "登录中…" : "注册中…";

    try {
      const payload =
        mode === "login"
          ? {
              phone: phoneInput.value.trim(),
              code: codeInput.value.trim(),
            }
          : {
              nickname: nameInput.value.trim(),
              phone: phoneInput.value.trim(),
              code: codeInput.value.trim(),
            };

      const res = await fetch(`/api/auth/${mode}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.code !== 0) throw new Error(data.message || "操作失败");

      localStorage.setItem("yijing_user", JSON.stringify(data.data));
      location.href = "/pages/home.html";
    } catch (err) {
      showError(err.message || "网络错误，请确认后端服务已启动");
      submitBtn.disabled = false;
      submitBtn.textContent = copy[mode].submit;
    }
  });

  setMode("login");
})();
