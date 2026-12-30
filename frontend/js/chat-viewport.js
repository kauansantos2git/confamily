/*
 * Encaixa a tela do chat no espaço realmente visível.
 * A barra inferior nunca muda de lugar: o teclado passa por cima dela. Só o chat se ajusta.
 */
export function ajustarAoTeclado(tela, menu) {
  const vv = window.visualViewport;
  let quadro = 0;

  function aplicar() {
    quadro = 0;
    // Com zoom de pinça o navegador cuida da posição; não mexemos.
    if (vv && vv.scale > 1.01) return;
    const alturaPagina = document.documentElement.clientHeight;
    const topo = vv ? vv.offsetTop : 0;
    const visivel = vv ? vv.height : window.innerHeight;
    const digitando = /^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName);
    const teclado = digitando && alturaPagina - visivel > 120;
    const celular = window.matchMedia('(max-width: 899px)').matches;

    // No iOS a página é deslocada ao focar o campo e a barra apareceria sobre o teclado.
    // Escondê-la mantém o efeito correto: ela continua no rodapé, atrás do teclado.
    document.body.classList.toggle('teclado-aberto', teclado);

    let fundo = topo + visivel;
    if (celular && !teclado) fundo = Math.min(fundo, menu.getBoundingClientRect().top);
    const altura = Math.max(0, fundo - topo);
    tela.style.top = `${topo}px`;
    tela.style.height = `${altura}px`;
    tela.style.setProperty('--campo-max', `${Math.round(Math.max(44, Math.min(140, altura * 0.3)))}px`);
    tela.classList.toggle('baixa', altura < 420);
  }
  const agendar = () => { if (!quadro) quadro = requestAnimationFrame(aplicar); };

  vv?.addEventListener('resize', agendar);
  vv?.addEventListener('scroll', agendar);
  window.addEventListener('resize', agendar);
  window.addEventListener('orientationchange', agendar);
  document.addEventListener('focusin', agendar);
  document.addEventListener('focusout', () => setTimeout(() => {
    if (!/^(TEXTAREA|INPUT)$/.test(document.activeElement?.tagName)) window.scrollTo(0, 0); // sobra de rolagem do iOS
    agendar();
  }, 60));
  aplicar();
}
