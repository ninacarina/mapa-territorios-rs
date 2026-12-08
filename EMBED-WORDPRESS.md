# Como colocar o mapa no site da AEPIM (WordPress)

1. Na página do WordPress, adicione um bloco **"HTML personalizado"** (Custom HTML).
2. Cole o código abaixo e salve.

```html
<div style="position:relative;width:100%;height:88vh;min-height:640px;border-radius:8px;overflow:hidden">
  <iframe
    src="https://ninacarina.github.io/mapa-territorios-rs/?embed=1"
    title="Mapa dos territórios tradicionais do RS"
    style="position:absolute;inset:0;width:100%;height:100%;border:0"
    loading="lazy"
    allow="clipboard-write; fullscreen"
    allowfullscreen>
  </iframe>
</div>
```

- Para abrir o mapa já numa vista específica (por exemplo, com o MapBiomas ligado),
  monte a vista no site, clique em **Copiar link desta vista** e use esse link no `src`
  (mantendo `embed=1` nele).
- No modo embed o painel começa recolhido (em telas estreitas) e aparece o botão
  **Abrir em tela cheia**.
- Se o WordPress for do wordpress.com em plano gratuito, ele remove iframes; em WordPress
  instalado no servidor da AEPIM funciona normalmente.
