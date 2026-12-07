(() => {
  const form = document.getElementById("auth-form");
  const tabs = document.querySelector(".tabs");
  const tabButtons = document.querySelectorAll(".tabs__btn");
  const nameField = document.getElementById("name-field");
  const confirmField = document.getElementById("confirm-field");
  const loginExtras = document.getElementById("login-extras");
  const title = document.getElementById("form-title");
  const subtitle = document.getElementById("form-subtitle");
  const submitBtn = document.getElementById("submit-btn");
  const footer = document.getElementById("form-footer");
  const errorEl = document.getElementById("form-error");
  const passwordInput = document.getElementById("password");
  const confirmInput = document.getElementById("confirm");
  const togglePassword = document.getElementById("toggle-password");
  const nameInput = document.getElementById("name");
  const phoneInput = document.getElementById("phone");

  const PHONE_RE = /^1[3-9]\d{9}$/;
  let mode = "login";

  try {
    const cached = JSON.parse(localStorage.getItem("yijing_user") || "null");
    if (cached?.id) location.replace("/pages/home.html");
  } catch (_) {}

  const copy = {
    login: {
      title: "手机号登录",
      subtitle: "用手机号进入你的衣境空间",
      submit: "登录",
      footer:
        '还没有账户？ <button type="button" class="link link--btn" data-switch="register">立即注册</button>',
      passwordAutocomplete: "current-password",
    },
    register: {
      title: "手机号注册",
      subtitle: "创建账户，开始整理衣橱",
      submit: "注册",
      footer:
        '已有账户？ <button type="button" class="link link--btn" data-switch="login">去登录</button>',
      passwordAutocomplete: "new-password",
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
    confirmField.classList.toggle("is-hidden", !isRegister);
    loginExtras.hidden = isRegister;

    nameInput.required = isRegister;
    confirmInput.required = isRegister;
    passwordInput.autocomplete = text.passwordAutocomplete;

    title.textContent = text.title;
    subtitle.textContent = text.subtitle;
    submitBtn.textContent = text.submit;
    footer.innerHTML = text.footer;
    clearError();
  }

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = "";
  }

  function showError(message) {
    errorEl.hidden = false;
    errorEl.textContent = message;
  }

  function validate() {
    const phone = phoneInput.value.trim();
    const password = passwordInput.value;
    const name = nameInput.value.trim();
    const confirm = confirmInput.value;

    if (!PHONE_RE.test(phone)) {
      showError("请输入正确的11位手机号");
      phoneInput.focus();
      return false;
    }
    if (password.length < 6) {
      showError("密码至少需要 6 位");
      passwordInput.focus();
      return false;
    }
    if (mode === "register") {
      if (!name) {
        showError("请填写昵称");
        nameInput.focus();
        return false;
      }
      if (password !== confirm) {
        showError("两次输入的密码不一致");
        confirmInput.focus();
        return false;
      }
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

  togglePassword.addEventListener("click", () => {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    togglePassword.textContent = show ? "隐藏" : "显示";
    togglePassword.setAttribute("aria-label", show ? "隐藏密码" : "显示密码");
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
              password: passwordInput.value,
            }
          : {
              nickname: nameInput.value.trim(),
              phone: phoneInput.value.trim(),
              password: passwordInput.value,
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
