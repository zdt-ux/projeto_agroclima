# AgroClima — Plataforma PWA de Inteligência Agroclimática

<p align="left">
  <img src="https://img.shields.io/badge/Vue.js-3.x-4FC08D?style=for-the-badge&logo=vue.js&logoColor=white" alt="Vue 3" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-CDN-38B2AC?style=for-the-badge&logo=tailwind-css&logoColor=white" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/PWA-Offline--First-16a34a?style=for-the-badge&logo=pwa&logoColor=white" alt="PWA Offline-First" />
  <img src="https://img.shields.io/badge/API-Open--Meteo-2563eb?style=for-the-badge" alt="Open-Meteo API" />
  <img src="https://img.shields.io/badge/License-MIT-gray?style=for-the-badge" alt="MIT License" />
</p>

O **AgroClima** é uma aplicação web progressiva (**PWA — Offline-First**) desenvolvida para apoiar produtores rurais e agrônomos na tomada de decisão diária no campo. O sistema combina **dados meteorológicos reais** (API Open-Meteo), **geolocalização em mapa interativo** (Leaflet + OpenStreetMap), **avaliação de trafegabilidade do solo (DAMS — inspirado no INMET/SISDAGRO)** e **cálculo de janela ideal de pulverização**, tudo com persistência local em **IndexedDB** para continuar funcionando mesmo em áreas rurais sem sinal de internet.

> Projeto concebido e desenvolvido durante Hackathon voltado à inovação no agronegócio, estruturado com arquitetura modular **zero-build** para deploy imediato no **GitHub Pages**.

---

## Principais Funcionalidades

- **Resumo dos Talhões:** painel consolidado com temperatura local, contagem de alertas hídricos ativos e tabela de status por cultura (soja, milho, algodão) e estágio fenológico.
- **Tempo no Campo (Tempo Real + 5 Dias):** temperatura, sensação térmica, umidade relativa, velocidade do vento, pressão atmosférica e previsão estendida de 5 dias com volume previsto de chuva.
- **Chuva e Perfil de Solo (DAMS):**
  - Gráfico pluviométrico dos últimos 7 dias com acumulado total em milímetros.
  - Monitoramento de umidade do solo em 3 profundidades (`0–10 cm`, `10–27 cm` e `27–81 cm`).
  - **Índice DAMS (Disponibilidade de Água e Manejo de Solo):** classifica automaticamente o risco de compactação para entrada de maquinário pesado (*Favorável*, *Atenção* ou *Inadequado*).
- **Pulverização Direta & Janela Horária Dinâmica:**
  - Avalia condições ideais em tempo real considerando **velocidade do vento** (inversão térmica vs. deriva), **temperatura** e **umidade relativa**.
  - Gera automaticamente a linha do tempo do dia (`06:00` às `21:00`) a partir da previsão horária da Open-Meteo, com detalhamento por faixa ao passar o mouse ou tocar.
- **Mapa Interativo + GPS (Raio de 5 km):** seleção de localização via GPS nativo do navegador ou clique direto no mapa (Leaflet), com fallback automático para Chapadão do Sul - MS (AMPASUL) e geocodificação reversa via Nominatim.
- **Arquitetura Offline-First (PWA):** instalável em celular ou desktop, com **Service Worker** (cache dos assets) e **IndexedDB** (armazenamento da última localização e último pacote climático consultado).

---

## Estrutura do Projeto

```text
Agroclima/
├── index.html                        # Ponto de entrada principal (pronto para GitHub Pages)
├── manifest.json                     # Manifesto PWA (instalação mobile/desktop)
├── sw.js                             # Service Worker (Cache-First local + Network-First APIs)
├── README.md                         # Documentação principal do repositório
├── LICENSE                           # Licença MIT
├── .gitignore                        # Regras de versionamento Git
├── .editorconfig                     # Padronização de indentação e encoding
├── .vscode/
│   └── extensions.json               # Extensões recomendadas (Live Server, Tailwind, EditorConfig)
├── assets/
│   ├── icons/
│   │   └── favicon.svg               # Ícone vetorial próprio da aplicação
│   └── screenshots/                  # Capturas de tela da interface para documentação
├── archive/
│   └── agroclima_dashboard_final.html # Protótipo inicial em arquivo único (legado)
├── docs/
│   └── architecture.md               # ADRs — Decisões arquiteturais e justificativas técnicas
└── src/
    ├── css/
    │   └── styles.css                # Estilos customizados, [v-cloak], animações e tema de login
    └── js/
        ├── config/
        │   └── tailwind.config.js    # Paleta customizada (agro / soil) e tipografia Inter
        ├── services/
        │   ├── db.js                 # Persistência offline via IndexedDB (AgroClima.db)
        │   ├── agronomy.js           # Regras agronômicas puras: DAMS e Pulverização (AgroClima.agronomy)
        │   └── weatherApi.js         # Cliente Open-Meteo + Nominatim + mapeamento WMO (AgroClima.weatherApi)
        ├── pwa.js                    # Registro e ciclo de vida do Service Worker
        └── app.js                    # Controlador principal Vue 3 (estado reativo, UI e mapa Leaflet)
```

---

## Como o Sistema Funciona

```mermaid
flowchart LR
    UI["Interface Vue 3 + Tailwind\n(index.html + app.js)"] --> Geo["GPS / Mapa Leaflet\n(Raio 5 km)"]
    Geo --> API["Open-Meteo + Nominatim\n(weatherApi.js)"]
    API --> Agro["Regras Agronômicas Puras\nDAMS + Pulverização\n(agronomy.js)"]
    API --> DB[("IndexedDB\nCache Climático Offline\n(db.js)")]
    Agro --> UI
    DB --> UI
    SW["Service Worker\n(sw.js)"] -. "Cache dos Assets Estáticos" .-> UI
```

### Fluxo de Execução

1. **Inicialização Offline-First:** ao abrir o sistema (`mounted`), o controlador lê do **IndexedDB** a última localização salva e o último pacote climático, garantindo exibição instantânea mesmo sem internet.
2. **Acesso e Geolocalização:** após o login (com suporte a **Acesso Rápido Demonstrativo**), o sistema solicita o GPS do dispositivo (ou aplica o fallback em Chapadão do Sul - MS) e permite ajustar a fazenda no mapa Leaflet com raio visual de **5 km**.
3. **Coleta Meteorológica Real:** o módulo `weatherApi.js` consulta a API pública **Open-Meteo** solicitando dados atuais, histórico diário de 7 dias (`past_days=7`), previsão de 5 dias e séries horárias de temperatura, vento, umidade do ar e umidade do solo em 3 camadas.
4. **Processamento Agronômico:** o módulo puro `agronomy.js` aplica as regras de decisão agronômica sobre os dados brutos:
   - **DAMS (Trafegabilidade do Solo):**

     | Classificação | Critério | Recomendação |
     | :--- | :--- | :--- |
     | **Favorável (Livre)** | Umidade superficial `< 35%` e chuva hoje `<= 5 mm` | Entrada livre de tratores, plantadeiras e pulverizadores |
     | **Atenção (Restrito)** | Umidade superficial `35%–47%` ou chuva hoje `> 5 mm` | Risco de compactação leve; avaliar peso e calibragem |
     | **Inadequado (Risco Alto)** | Umidade superficial `>= 48%` ou chuva hoje `> 15 mm` | Evitar trânsito de maquinário pesado |

   - **Pulverização Direta (Condições Atuais e Janela Horária):**

     | Parâmetro | Ideal | Atenção / Restrito | Inadequado |
     | :--- | :--- | :--- | :--- |
     | **Velocidade do Vento** | `3 a 10 km/h` | `< 3 km/h` (inversão térmica) ou `10,1 a 15 km/h` (deriva) | `> 15 km/h` (deriva severa) |
     | **Temperatura** | `<= 30 °C` | — | `> 30 °C` (evaporação alta) |
     | **Umidade Relativa** | `>= 55%` | — | `< 55%` (evaporação de gotas) |

5. **Persistência Local:** sempre que uma consulta bem-sucedida retorna da API, o pacote consolidado é gravado no IndexedDB, atualizando o carimbo de horário e preparando o app para eventual queda de sinal no campo.

---

## Como Executar Localmente

O projeto adota arquitetura **zero-build** (sem necessidade de `npm install` ou compilação). Para garantir que o **Service Worker**, o **Manifesto PWA** e o **GPS** funcionem sem restrições de segurança do navegador, execute via servidor HTTP local:

### Opção 1 — Visual Studio Code (Recomendado)

1. Clone o repositório e abra a pasta `Agroclima` no **VS Code**.
2. Instale a extensão recomendada **Live Server** (`ritwickdey.LiveServer`).
3. Clique com o botão direito em `index.html` e selecione **"Open with Live Server"**.
4. Na tela inicial, clique em **"Acesso Rápido (Demonstração)"** ou informe qualquer usuário e senha para explorar o painel.

### Opção 2 — Servidor Estático via Terminal

Com Python instalado:

```bash
python -m http.server 5500
```

Ou com Node.js (`npx`):

```bash
npx serve .
```

Acesse `http://localhost:5500` no navegador.

---

## Como Publicar no GitHub e Ativar o GitHub Pages

1. Inicialize o repositório Git na pasta `Agroclima` e envie para o GitHub:

   ```bash
   git init
   git add .
   git commit -m "feat: estrutura inicial modular do AgroClima PWA"
   git branch -M main
   git remote add origin https://github.com/SEU-USUARIO/Agroclima.git
   git push -u origin main
   ```

2. No repositório do GitHub, acesse **Settings → Pages**.
3. Em **Build and deployment → Source**, selecione **Deploy from a branch**.
4. Escolha a branch **`main`** e a pasta **`/ (root)`**, depois clique em **Save**.
5. Em poucos segundos, seu projeto estará online em `https://SEU-USUARIO.github.io/Agroclima/` com suporte completo a HTTPS, GPS e instalação PWA!

---

## Decisões Arquiteturais

Os motivos técnicos por trás das escolhas do projeto (arquitetura zero-build, namespace modular sem bundler, estratégia Offline-First com IndexedDB + Service Worker e APIs abertas sem exposição de chaves) estão documentados em [`docs/architecture.md`](./docs/architecture.md).

---

## Licença

Este projeto está sob a licença **MIT**. Consulte o arquivo [`LICENSE`](./LICENSE) para mais detalhes.
