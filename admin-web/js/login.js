(() => {
  const { getAdmin, setAdmin, api } = window.AdminAPI;
  const form = document.getElementById("login-form");
  const phoneInput = document.getElementById("phone");
  const passwordInput = document.getElementById("password");
  const errorEl = document.getElementById("error");
  const submitBtn = document.getElementById("submit");
  const PHONE_RE = /^1[3-9]\d{9}$/;

  const cached = getAdmin();
  if (cached?.id && cached?.can_admin) {
    location.replace("./app.html");
  }

  phoneInput.addEventListener("input", () => {
    phoneInput.value = phoneInput.value.replace(/\D/g, "").slice(0, 11);
  });

  function showError(msg) {
    errorEl.hidden = false;
    errorEl.textContent = msg;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.hidden = true;
    const phone = phoneInput.value.trim();
    const password = passwordInput.value;
    if (!PHONE_RE.test(phone)) {
      showError("请输入正确的11位手机号");
      return;
    }
    if (password.length < 6) {
      showError("密码至少 6 位");
      return;
    }

    submitBtn.disabled = true;
    submitBtn.textContent = "登录中…";
    try {
      const user = await api("/api/auth/admin-login", {
        method: "POST",
        body: { phone, password },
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
