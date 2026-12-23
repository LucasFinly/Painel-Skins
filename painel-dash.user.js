// ==UserScript==
// @name         Painel de skins: atualizar DashSkins
// @namespace    https://lucasfinly.github.io/Painel-Skins/
// @version      1.0
// @description  Põe um botão na DashSkins que lê os preços de lá e volta para o Painel de skins com eles.
// @match        https://dashskins.gg/*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://lucasfinly.github.io/Painel-Skins/painel-dash.user.js
// @updateURL    https://lucasfinly.github.io/Painel-Skins/painel-dash.user.js
// ==/UserScript==
(function () {
  if (document.getElementById('painel-dash-btn')) return;
  const b = document.createElement('button');
  b.id = 'painel-dash-btn';
  b.textContent = 'Atualizar painel de skins';
  b.style.cssText = 'position:fixed;z-index:2147483646;right:16px;bottom:16px;padding:10px 18px;border:0;border-radius:999px;background:#4fc48c;color:#111;font:600 14px system-ui,-apple-system,Segoe UI,sans-serif;cursor:pointer;box-shadow:0 4px 16px rgba(0,0,0,.45)';
  b.addEventListener('click', () => {
    b.disabled = true;
    b.textContent = 'Lendo os preços…';
    const s = document.createElement('script');
    s.src = 'https://lucasfinly.github.io/Painel-Skins/dash.js?t=' + Date.now();
    s.onerror = () => { b.disabled = false; b.textContent = 'Não carregou, tente de novo'; };
    document.body.appendChild(s);
  });
  document.body.appendChild(b);
})();
