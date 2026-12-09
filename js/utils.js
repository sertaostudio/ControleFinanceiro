/* Funções auxiliares usadas por todos os módulos. */
(function () {
  const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

  /** Formata um número em reais: 1250.5 -> "R$ 1.250,50" */
  function formatBRL(value) {
    return brl.format(Number(value) || 0);
  }

  /** Converte o texto digitado (só dígitos viram centavos) em número: "125050" -> 1250.5 */
  function parseBRL(text) {
    const digits = String(text || "").replace(/\D/g, "");
    return digits ? parseInt(digits, 10) / 100 : 0;
  }

  /** Nome do mês em português: "dezembro de 2026" */
  function monthLabel(date) {
    const d = date || new Date();
    const text = d.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
    return text.charAt(0).toUpperCase() + text.slice(1);
  }

  /** Quantidade de dias do mês (28, 29, 30 ou 31). month: 0 a 11 */
  function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
  }

  let toastTimer = null;
  function toast(message) {
    const el = document.getElementById("toast");
    if (!el) return;
    el.textContent = message;
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.classList.remove("is-visible"); }, 2200);
  }

  window.Utils = {
    formatBRL: formatBRL,
    parseBRL: parseBRL,
    monthLabel: monthLabel,
    daysInMonth: daysInMonth,
    toast: toast
  };
})();
