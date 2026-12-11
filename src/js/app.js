/**
 * Controlador Principal da Aplicação Vue 3 - AgroClima Dashboard
 * Orquestra estado reativo, navegação, mapa Leaflet e integração com serviços modulares.
 */
(function initApp(global) {
    const { createApp } = Vue;
    const { db, agronomy, weatherApi } = global.AgroClima;

    const DEFAULT_FALLBACK_LOCATION = {
        lat: -18.7958,
        lon: -52.6223,
        name: 'Chapadão do Sul - MS (AMPASUL)',
    };

    const TAB_TITLES = {
        resumo: 'Resumo dos Talhões',
        tempo: 'Tempo no Campo',
        solo: 'Chuva e Solo',
        pulverizacao: 'Pulverização Direta',
    };

    createApp({
        data() {
            return {
                // Autenticação demonstrativa (Hackathon / Portfólio)
                isLoggedIn: false,
                showForgotModal: false,
                forgotEmail: '',
                forgotSuccess: false,
                currentTab: 'resumo',
                loginForm: {
                    user: '',
                    password: '',
                    remember: false,
                },

                // Localização e Mapa Leaflet
                showLocationModal: false,
                isLoadingLocation: false,
                isLoadingWeather: false,
                isOfflineData: false,
                lastUpdatedAt: null,
                weatherError: '',
                map: null,
                marker: null,
                circle: null,
                selectedLocation: { lat: null, lon: null },
                locationName: 'Buscando local...',

                // Dados demonstrativos dos Talhões
                talhoes: [
                    { nome: 'Talhão 01 - Sul', cultura: 'Soja', area: '120', estagio: 'Floração', status: 'bom', statusText: 'Normal' },
                    { nome: 'Talhão 02 - Norte', cultura: 'Milho', area: '85', estagio: 'Emergência', status: 'atencao', statusText: 'Déficit Hídrico' },
                    { nome: 'Talhão 03 - Sede', cultura: 'Soja', area: '145', estagio: 'Floração', status: 'critico', statusText: 'Baixa Umidade' },
                    { nome: 'Talhão 04 - Leste', cultura: 'Algodão', area: '100', estagio: 'Desenvolvimento', status: 'bom', statusText: 'Normal' },
                ],

                // Dados Climáticos (atualizados via Open-Meteo / IndexedDB)
                climaAtual: {
                    temp: 28,
                    sensacao: 30,
                    umidade: 65,
                    vento: 12,
                    pressao: 1012,
                    descricao: 'Parcialmente Nublado',
                    icone: 'fa-solid fa-cloud-sun text-yellow-300',
                },
                previsao: [
                    { dia: 'Seg', max: 29, min: 18, chuva: 0, icone: 'fa-solid fa-sun', cor: 'text-yellow-400' },
                    { dia: 'Ter', max: 31, min: 19, chuva: 0, icone: 'fa-solid fa-cloud-sun', cor: 'text-yellow-500' },
                    { dia: 'Qua', max: 27, min: 20, chuva: 15, icone: 'fa-solid fa-cloud-showers-heavy', cor: 'text-blue-500' },
                    { dia: 'Qui', max: 25, min: 18, chuva: 22, icone: 'fa-solid fa-cloud-rain', cor: 'text-blue-400' },
                    { dia: 'Sex', max: 28, min: 17, chuva: 2, icone: 'fa-solid fa-cloud', cor: 'text-gray-400' },
                ],
                historicoChuva: [
                    { dia: 'Sex', data: '', valor: 2.0 },
                    { dia: 'Sáb', data: '', valor: 8.5 },
                    { dia: 'Dom', data: '', valor: 0.0 },
                    { dia: 'Seg', data: '', valor: 14.2 },
                    { dia: 'Ter', data: '', valor: 6.7 },
                    { dia: 'Qua', data: '', valor: 2.0 },
                    { dia: 'Qui', data: '', valor: 0.0 },
                ],
                soloUmidade: {
                    superficie: 42,
                    raiz: 35,
                    fundo: 34,
                    chuvaHoje: 0.0,
                },
                pulverizacaoDados: {
                    vento: 8,
                    temp: 24,
                    umidade: 65,
                },
                janelaPulverizacao: agronomy.getDefaultSprayTimeline(),
            };
        },

        async mounted() {
            const [savedLoc, savedName, offlineWeather] = await Promise.all([
                db.get('user_location'),
                db.get('user_location_name'),
                db.get('last_weather_bundle'),
            ]);

            if (offlineWeather) {
                this.applyWeatherBundle(offlineWeather);
                this.isOfflineData = true;
            }

            if (savedLoc?.lat && savedLoc?.lon) {
                this.selectedLocation = savedLoc;
                this.locationName = savedName || `Lat: ${savedLoc.lat.toFixed(2)}, Lon: ${savedLoc.lon.toFixed(2)}`;
            }
        },

        computed: {
            currentDate() {
                return new Date().toLocaleDateString('pt-BR', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                });
            },
            lastUpdatedLabel() {
                if (!this.lastUpdatedAt) return '';
                const date = new Date(this.lastUpdatedAt);
                return date.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
            },
            totalChuva7Dias() {
                const total = this.historicoChuva.reduce((acc, item) => acc + (Number(item.valor) || 0), 0);
                return total.toFixed(1);
            },
            maxChuva7Dias() {
                const max = Math.max(...this.historicoChuva.map((item) => Number(item.valor) || 0));
                return max > 0 ? max : 20;
            },
            alertasAtivosCount() {
                return this.talhoes.filter((t) => t.status !== 'bom').length;
            },
            damsAvaliacao() {
                return agronomy.evaluateDAMS(this.soloUmidade.superficie, this.soloUmidade.chuvaHoje);
            },
            avaliacaoVento() {
                return agronomy.evaluateWind(this.pulverizacaoDados.vento);
            },
            avaliacaoTemp() {
                return agronomy.evaluateTemperature(this.pulverizacaoDados.temp);
            },
            avaliacaoUmidade() {
                return agronomy.evaluateHumidity(this.pulverizacaoDados.umidade);
            },
            condicaoGeral() {
                return agronomy.evaluateOverallSpraying(this.pulverizacaoDados);
            },
        },

        methods: {
            getBarHeight(valor) {
                const v = Number(valor) || 0;
                if (v <= 0) return '6px';
                const pct = Math.min(Math.max((v / this.maxChuva7Dias) * 100, 12), 100);
                return `${pct.toFixed(0)}%`;
            },

            getSoilColor(pct) {
                return agronomy.getSoilColor(pct);
            },

            applyWeatherBundle(bundle) {
                if (!bundle) return;
                if (bundle.climaAtual) this.climaAtual = bundle.climaAtual;
                if (bundle.previsao?.length) this.previsao = bundle.previsao;
                if (bundle.historicoChuva?.length) this.historicoChuva = bundle.historicoChuva;
                if (bundle.soloUmidade) this.soloUmidade = bundle.soloUmidade;
                if (bundle.pulverizacaoDados) this.pulverizacaoDados = bundle.pulverizacaoDados;
                if (bundle.janelaPulverizacao?.length) this.janelaPulverizacao = bundle.janelaPulverizacao;
                if (bundle.updatedAt) this.lastUpdatedAt = bundle.updatedAt;
            },

            async loadWeatherData(lat, lon) {
                this.isLoadingWeather = true;
                this.weatherError = '';

                try {
                    const bundle = await weatherApi.fetchWeatherBundle(lat, lon);
                    this.applyWeatherBundle(bundle);
                    this.isOfflineData = false;
                    await db.save('last_weather_bundle', bundle);
                } catch (err) {
                    console.error('[AgroClima] Erro ao buscar dados climáticos:', err);
                    this.isOfflineData = true;
                    this.weatherError = 'Sem conexão com a API climática. Exibindo último cache salvo.';
                } finally {
                    this.isLoadingWeather = false;
                }
            },

            async refreshWeather() {
                if (this.selectedLocation.lat && this.selectedLocation.lon) {
                    await this.loadWeatherData(this.selectedLocation.lat, this.selectedLocation.lon);
                } else {
                    this.getLocationGPS(true);
                }
            },

            async resolveLocationName(lat, lon) {
                const name = await weatherApi.fetchLocationName(lat, lon);
                this.locationName = name;
                await db.save('user_location_name', name);
            },

            // --- Mapa e Geolocalização ---
            openLocationModal() {
                this.showLocationModal = true;
                this.$nextTick(() => {
                    if (!this.map) {
                        const initLat = this.selectedLocation.lat || -15.7801;
                        const initLon = this.selectedLocation.lon || -47.9292;
                        const initZoom = this.selectedLocation.lat ? 12 : 4;

                        this.map = L.map('map').setView([initLat, initLon], initZoom);

                        // Camadas base compatíveis com file://, navegadores com bloqueio de Referer e GitHub Pages
                        const streetLayer = L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
                            subdomains: 'abcd',
                            maxZoom: 19,
                            attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
                        });

                        const satelliteLayer = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
                            maxZoom: 19,
                            attribution: 'Tiles &copy; Esri',
                        });

                        streetLayer.addTo(this.map);
                        L.control.layers({ Mapa: streetLayer, Satélite: satelliteLayer }).addTo(this.map);

                        this.map.on('click', (e) => {
                            this.setMarker(e.latlng.lat, e.latlng.lng);
                        });
                    }

                    setTimeout(() => {
                        this.map.invalidateSize();
                        if (this.selectedLocation.lat) {
                            this.setMarker(this.selectedLocation.lat, this.selectedLocation.lon);
                            if (this.circle) this.map.fitBounds(this.circle.getBounds());
                        }
                    }, 250);
                });
            },

            closeLocationModal() {
                this.showLocationModal = false;
            },

            setMarker(lat, lon) {
                if (this.map) {
                    if (this.marker) {
                        this.marker.setLatLng([lat, lon]);
                    } else {
                        this.marker = L.marker([lat, lon]).addTo(this.map);
                    }

                    if (this.circle) {
                        this.circle.setLatLng([lat, lon]);
                    } else {
                        this.circle = L.circle([lat, lon], {
                            color: '#16a34a',
                            fillColor: '#22c55e',
                            fillOpacity: 0.15,
                            radius: 5000, // Raio agronômico de 5 km
                        }).addTo(this.map);
                    }
                }
                this.selectedLocation = { lat, lon };
            },

            async applyFallbackLocation(silent) {
                const { lat, lon, name } = DEFAULT_FALLBACK_LOCATION;
                this.setMarker(lat, lon);
                if (this.map && this.circle) {
                    this.map.fitBounds(this.circle.getBounds());
                }
                if (silent) {
                    this.locationName = name;
                    await db.save('user_location', { lat, lon });
                    await db.save('user_location_name', name);
                    await this.loadWeatherData(lat, lon);
                }
            },

            getLocationGPS(silent = false) {
                this.isLoadingLocation = true;

                if (!('geolocation' in navigator)) {
                    this.isLoadingLocation = false;
                    if (!silent) {
                        alert('Geolocalização não é suportada por este navegador. Usando localização padrão.');
                    }
                    this.applyFallbackLocation(silent);
                    return;
                }

                navigator.geolocation.getCurrentPosition(
                    async (position) => {
                        const { latitude: lat, longitude: lon } = position.coords;
                        this.setMarker(lat, lon);
                        if (this.map && this.circle) {
                            this.map.fitBounds(this.circle.getBounds());
                        }
                        this.isLoadingLocation = false;
                        if (silent) {
                            await this.confirmLocation();
                        }
                    },
                    async () => {
                        this.isLoadingLocation = false;
                        if (!silent) {
                            alert(`Não foi possível obter o GPS. Usando localização padrão (${DEFAULT_FALLBACK_LOCATION.name}).`);
                        }
                        await this.applyFallbackLocation(silent);
                    },
                    { enableHighAccuracy: true, timeout: 8000 }
                );
            },

            async confirmLocation() {
                this.closeLocationModal();

                if (this.selectedLocation.lat && this.selectedLocation.lon) {
                    const { lat, lon } = this.selectedLocation;
                    await db.save('user_location', { lat, lon });
                    this.resolveLocationName(lat, lon);
                    await this.loadWeatherData(lat, lon);
                }
            },

            // --- Autenticação e Navegação ---
            enterDashboard() {
                this.isLoggedIn = true;
                if (!this.selectedLocation.lat) {
                    this.getLocationGPS(true);
                } else {
                    this.loadWeatherData(this.selectedLocation.lat, this.selectedLocation.lon);
                }
            },

            login() {
                if (this.loginForm.user.trim() && this.loginForm.password.trim()) {
                    this.enterDashboard();
                }
            },

            loginDemo() {
                this.loginForm.user = 'produtor@agroclima.com';
                this.loginForm.password = 'demo1234';
                this.enterDashboard();
            },

            logout() {
                this.isLoggedIn = false;
                this.loginForm.password = '';
            },

            sendPasswordReset() {
                if (this.forgotEmail.trim()) {
                    this.forgotSuccess = true;
                    setTimeout(() => {
                        this.showForgotModal = false;
                        this.forgotSuccess = false;
                        this.forgotEmail = '';
                    }, 2500);
                }
            },

            getTabTitle() {
                return TAB_TITLES[this.currentTab] || 'Dashboard';
            },

            getStatusColor(status) {
                switch (status) {
                    case 'bom':
                        return 'bg-green-500';
                    case 'atencao':
                        return 'bg-yellow-500';
                    case 'critico':
                        return 'bg-red-500';
                    default:
                        return 'bg-gray-500';
                }
            },
        },
    }).mount('#app');
})(window);
