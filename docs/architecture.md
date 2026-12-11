# Decisões Arquiteturais (ADRs) — AgroClima

Este documento registra o **porquê** das principais decisões técnicas tomadas na arquitetura e refatoração do **AgroClima**, incluindo os trade-offs avaliados e as alternativas descartadas.

---

## ADR-001: Arquitetura Zero-Build (Estática) com Namespace Modular

- **Contexto:** O AgroClima nasceu em um Hackathon e precisa ser executado com facilidade em ambiente acadêmico, demonstrações presenciais, VS Code (Live Server) e hospedagem gratuita via **GitHub Pages**, sem exigir pipeline de CI/CD ou instalação de dependências locais.
- **Decisão:** Manter a aplicação 100% estática (HTML + CSS + Vue 3 via CDN + Tailwind via CDN), organizando o código em módulos separados sob um único namespace global (`window.AgroClima`) dividido por responsabilidade (`db`, `agronomy`, `weatherApi`, `app`).
- **Alternativas consideradas:**
  - *Vite + Vue SFC + npm:* oferece tree-shaking e build otimizado, mas exige `npm install` e workflow de build para GitHub Pages, aumentando a barreira de execução local.
  - *ES Modules nativos (`type="module"`):* funcionam bem em HTTP, mas falham em abertura direta via `file://` devido a restrições de CORS e exigem cuidado extra com a ordem síncrona da configuração do Tailwind CDN.
- **Trade-offs:** Menor otimização de bundle em comparação a um build Vite/Tailwind CLI, compensado por simplicidade operacional, zero setup e manutenção clara por módulos.

---

## ADR-002: Separação de Regras Agronômicas em Funções Puras (`agronomy.js`)

- **Contexto:** Na versão inicial de Hackathon, as regras de negócio (cálculo DAMS e avaliação de pulverização) estavam acopladas às propriedades `computed` do componente Vue e comparavam strings de texto (ex.: `.includes('Inadequado')`) para decidir o status geral.
- **Decisão:** Extrair toda a inteligência agronômica para `src/js/services/agronomy.js` como funções puras que retornam códigos estruturados (`ideal`, `restrito`, `inadequado`) além das classes de apresentação.
- **Benefícios:**
  - Elimina acoplamento frágil baseado em texto traduzido.
  - Permite reutilizar exatamente as mesmas regras tanto na avaliação do clima atual quanto na linha do tempo dinâmica da janela horária de pulverização (`06:00`–`21:00`).
  - Facilita futuros testes unitários automatizados sem depender de DOM ou Vue.

---

## ADR-003: Estratégia Offline-First com Service Worker + IndexedDB

- **Contexto:** Propriedades rurais frequentemente sofrem com instabilidade ou ausência total de conexão móvel no talhão.
- **Decisão:** Combinar duas camadas complementares de persistência:
  1. **Service Worker (`sw.js`):** aplica estratégia *Cache-First* para o shell da aplicação (HTML, CSS, JS, ícone e manifesto), com versionamento de cache (`agroclima-v2`) e limpeza automática de caches obsoletos no evento `activate`.
  2. **IndexedDB (`db.js`):** armazena a localização selecionada e o último pacote climático consolidado (`last_weather_bundle`), com serialização segura contra `DataCloneError` de Proxies do Vue 3.
- **Benefícios:** O produtor consegue abrir o app instalado mesmo sem internet e consultar os últimos dados sincronizados, com aviso visual claro de modo offline.

---

## ADR-004: Consumo Direto de APIs Abertas (Open-Meteo e Nominatim)

- **Contexto:** Projetos de portfólio hospedados em sites estáticos (GitHub Pages) não devem embutir chaves de API privadas no front-end.
- **Decisão:** Utilizar **Open-Meteo** (dados meteorológicos e umidade do solo em múltiplas profundidades) e **Nominatim / OpenStreetMap** (geocodificação reversa), ambas abertas e sem necessidade de token secreto no cliente.
- **Correção crítica aplicada:** Ao requisitar `past_days=7` na Open-Meteo, o índice `0` do array horário corresponde a 7 dias atrás. A resolução do índice de umidade do solo foi ajustada para casar com o carimbo de hora atual (`data.current.time`), garantindo leitura atualizada do perfil do solo.
