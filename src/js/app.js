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
                loginError: '',

                // Localização e Mapa Leaflet
                showLocationModal: false,
                isLoadingLocation: false,
                isLoadingWeather: false,
                isOfflineData: false,
                lastUpdatedAt: null,
                weatherError: '',
                weatherRequestId: 0,
                geoRequestId: 0,
                selectedSpraySlot: null,
                map: null,
                marker: null,
                circle: null,
                selectedLocation: { lat: null, lon: null },
                confirmedLocation: { lat: null, lon: null },
                locationName: 'Buscando local...',
                locationSearchQuery: '',
                locationSearchResults: [],
                isSearchingLocation: false,
                locationSearchError: '',
                locationStatus: '',
                mapLoadError: '',

                // Dados demonstrativos dos Talhões
                talhaoFilter: 'todos',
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
                    icone: 'fa-solid fa-cloud-sun text-amber-200',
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
            global.addEventListener('keydown', this.handleGlobalKeydown);

            const [savedLoc, savedName, offlineWeather, rememberedUser] = await Promise.all([
                db.get('user_location'),
                db.get('user_location_name'),
                db.get('last_weather_bundle'),
                db.get('remembered_user'),
            ]);

            if (rememberedUser) {
                this.loginForm.user = rememberedUser;
                this.loginForm.remember = true;
            }

            if (offlineWeather) {
                this.applyWeatherBundle(offlineWeather);
                this.isOfflineData = true;
            }

            if (savedLoc && Number.isFinite(savedLoc.lat) && Number.isFinite(savedLoc.lon)) {
                this.selectedLocation = { lat: savedLoc.lat, lon: savedLoc.lon };
                this.confirmedLocation = { lat: savedLoc.lat, lon: savedLoc.lon };
                this.locationName = savedName || `Lat: ${savedLoc.lat.toFixed(2)}, Lon: ${savedLoc.lon.toFixed(2)}`;
            }
        },

        beforeUnmount() {
            global.removeEventListener('keydown', this.handleGlobalKeydown);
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
            filteredTalhoes() {
                if (this.talhaoFilter === 'alerta') {
                    return this.talhoes.filter((t) => t.status !== 'bom');
                }
                return this.talhoes;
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
                if (bundle.janelaPulverizacao?.length) {
                    this.janelaPulverizacao = bundle.janelaPulverizacao;
                    this.selectedSpraySlot = null;
                }
                if (bundle.updatedAt) this.lastUpdatedAt = bundle.updatedAt;
            },

            async loadWeatherData(lat, lon) {
                const requestId = ++this.weatherRequestId;
                this.isLoadingWeather = true;
                this.weatherError = '';

                try {
                    const bundle = await weatherApi.fetchWeatherBundle(lat, lon);
                    if (requestId !== this.weatherRequestId) return;
                    this.applyWeatherBundle(bundle);
                    this.isOfflineData = false;
                    await db.save('last_weather_bundle', bundle);
                } catch (err) {
                    if (requestId !== this.weatherRequestId) return;
                    console.error('[AgroClima] Erro ao buscar dados climáticos:', err);
                    this.isOfflineData = true;
                    this.weatherError = 'Sem conexão com a API climática. Exibindo último cache salvo.';
                } finally {
                    if (requestId === this.weatherRequestId) {
                        this.isLoadingWeather = false;
                    }
                }
            },

            async refreshWeather() {
                if (this.confirmedLocation.lat != null && this.confirmedLocation.lon != null) {
                    await this.loadWeatherData(this.confirmedLocation.lat, this.confirmedLocation.lon);
                } else {
                    this.getLocationGPS(true);
                }
            },

            async resolveLocationName(lat, lon) {
                const requestId = ++this.geoRequestId;
                const name = await weatherApi.fetchLocationName(lat, lon);
                if (requestId !== this.geoRequestId) return;
                this.locationName = name;
                await db.save('user_location_name', name);
            },

            // --- Mapa e Geolocalização ---
            openLocationModal() {
                this.selectedLocation = { ...this.confirmedLocation };
                this.locationSearchError = '';
                this.mapLoadError = '';
                this.showLocationModal = true;

                this.$nextTick(() => {
                    setTimeout(() => {
                        if (!this.showLocationModal) return;
                        if (typeof L === 'undefined') {
                            this.mapLoadError = 'Mapa interativo indisponível offline. Você ainda pode usar o GPS ou tentar novamente com conexão.';
                            return;
                        }

                        if (!this.map) {
                            const hasSaved = this.selectedLocation.lat != null && this.selectedLocation.lon != null;
                            const initLat = hasSaved ? this.selectedLocation.lat : -15.7801;
                            const initLon = hasSaved ? this.selectedLocation.lon : -47.9292;
                            const initZoom = hasSaved ? 12 : 4;

                            this.map = L.map('map').setView([initLat, initLon], initZoom);

                            // Camadas padrão Google Maps (Mapa + Satélite Híbrido) e fallback OpenStreetMap
                            const googleStreets = L.tileLayer('https://mt{s}.google.com/vt/lyrs=m&hl=pt-BR&x={x}&y={y}&z={z}', {
                                subdomains: ['0', '1', '2', '3'],
                                maxZoom: 20,
                                attribution: '&copy; Google Maps',
                            });

                            const googleHybrid = L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&hl=pt-BR&x={x}&y={y}&z={z}', {
                                subdomains: ['0', '1', '2', '3'],
                                maxZoom: 20,
                                attribution: '&copy; Google Satélite',
                            });

                            const osmLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
                                maxZoom: 19,
                                attribution: '&copy; OpenStreetMap contributors',
                            });

                            googleStreets.addTo(this.map);
                            L.control.layers({
                                'Google Mapa': googleStreets,
                                'Google Satélite': googleHybrid,
                                OpenStreetMap: osmLayer,
                            }).addTo(this.map);

                            this.map.on('click', (e) => {
                                this.setMarker(e.latlng.lat, e.latlng.lng);
                            });
                        }

                        this.map.invalidateSize(true);
                        if (this.selectedLocation.lat != null && this.selectedLocation.lon != null) {
                            this.setMarker(this.selectedLocation.lat, this.selectedLocation.lon);
                            if (this.circle) this.map.fitBounds(this.circle.getBounds());
                        }
                    }, 120);
                });
            },

            async searchLocation() {
                const query = this.locationSearchQuery.trim();
                if (query.length < 2) {
                    this.locationSearchResults = [];
                    this.locationSearchError = 'Digite pelo menos 2 caracteres para buscar.';
                    return;
                }

                this.isSearchingLocation = true;
                this.locationSearchError = '';
                try {
                    const results = await weatherApi.searchLocations(query);
                    this.locationSearchResults = results;
                    if (!results.length) {
                        this.locationSearchError = 'Nenhum local encontrado. Tente outro nome de cidade ou região.';
                    }
                } catch (err) {
                    console.warn('[AgroClima:Geo] Erro na busca de endereço:', err);
                    this.locationSearchResults = [];
                    this.locationSearchError = 'Não foi possível buscar o local agora. Use o GPS ou clique no mapa.';
                } finally {
                    this.isSearchingLocation = false;
                }
            },

            selectSearchResult(item) {
                this.setMarker(item.lat, item.lon);
                if (this.map && this.circle) {
                    this.map.fitBounds(this.circle.getBounds());
                }
                this.locationSearchResults = [];
                this.locationSearchQuery = item.name;
            },

            closeLocationModal() {
                this.showLocationModal = false;
                this.locationSearchResults = [];
                this.locationSearchError = '';
                this.selectedLocation = { ...this.confirmedLocation };
            },

            destroyMap() {
                if (this.map) {
                    this.map.remove();
                    this.map = null;
                    this.marker = null;
                    this.circle = null;
                }
            },

            setMarker(lat, lon) {
                if (this.map) {
                    if (this.marker) {
                        this.marker.setLatLng([lat, lon]);
                    } else {
                        this.marker = L.marker([lat, lon], { draggable: true }).addTo(this.map);
                        this.marker.on('dragend', (event) => {
                            const pos = event.target.getLatLng();
                            this.setMarker(pos.lat, pos.lng);
                            this.locationStatus = 'Pino ajustado manualmente no mapa.';
                        });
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

            getBrowserPosition(options) {
                return new Promise((resolve, reject) => {
                    navigator.geolocation.getCurrentPosition(resolve, reject, options);
                });
            },

            async applyResolvedLocation({ lat, lon, name, statusText }, silent) {
                this.setMarker(lat, lon);
                if (this.map && this.circle) {
                    this.map.fitBounds(this.circle.getBounds());
                }
                if (statusText) {
                    this.locationStatus = statusText;
                }
                if (silent) {
                    this.confirmedLocation = { lat, lon };
                    await db.save('user_location', { lat, lon });
                    if (name) {
                        this.locationName = name;
                        await db.save('user_location_name', name);
                    } else {
                        this.resolveLocationName(lat, lon);
                    }
                    await this.loadWeatherData(lat, lon);
                }
            },

            async getLocationGPS(silent = false) {
                this.isLoadingLocation = true;
                this.locationSearchError = '';
                this.locationStatus = '';

                try {
                    // 1. Tenta GPS / Geolocalização nativa do navegador (alta precisão -> fallback rede)
                    if ('geolocation' in navigator) {
                        try {
                            let pos;
                            try {
                                pos = await this.getBrowserPosition({ enableHighAccuracy: true, timeout: 7000, maximumAge: 60000 });
                            } catch (highAccErr) {
                                // Código 2 (indisponível) ou 3 (timeout): tenta localização via Wi-Fi/rede do navegador
                                if (highAccErr && (highAccErr.code === 2 || highAccErr.code === 3)) {
                                    pos = await this.getBrowserPosition({ enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 });
                                } else {
                                    throw highAccErr;
                                }
                            }

                            const { latitude: lat, longitude: lon, accuracy } = pos.coords;
                            const accLabel = Number.isFinite(accuracy) ? ` (precisão ~${Math.round(accuracy)} m)` : '';
                            await this.applyResolvedLocation({
                                lat,
                                lon,
                                statusText: `Localização obtida via GPS do dispositivo${accLabel}.`,
                            }, silent);
                            return;
                        } catch (geoErr) {
                            console.warn('[AgroClima:Geo] GPS do navegador indisponível, tentando geolocalização por IP:', geoErr);
                        }
                    }

                    // 2. Fallback real via geolocalização por IP (funciona em desktop sem GPS, HTTP ou file://)
                    const ipLoc = await weatherApi.fetchIpLocation();
                    if (ipLoc) {
                        await this.applyResolvedLocation({
                            lat: ipLoc.lat,
                            lon: ipLoc.lon,
                            name: ipLoc.name,
                            statusText: 'Localização aproximada via rede/IP. Arraste o pino ou busque sua cidade para ajustar.',
                        }, silent);
                        return;
                    }

                    // 3. Último recurso offline: localização padrão
                    await this.applyResolvedLocation({
                        ...DEFAULT_FALLBACK_LOCATION,
                        statusText: `GPS e rede indisponíveis. Usando referência padrão (${DEFAULT_FALLBACK_LOCATION.name}).`,
                    }, silent);
                } finally {
                    this.isLoadingLocation = false;
                }
            },

            async confirmLocation() {
                const target = { ...this.selectedLocation };
                this.showLocationModal = false;

                if (target.lat != null && target.lon != null) {
                    const { lat, lon } = target;
                    this.confirmedLocation = { lat, lon };
                    this.locationName = 'Buscando local...';
                    await db.save('user_location', { lat, lon });
                    this.resolveLocationName(lat, lon);
                    await this.loadWeatherData(lat, lon);
                }
            },

            // --- Autenticação e Navegação ---
            enterDashboard() {
                this.isLoggedIn = true;
                if (this.confirmedLocation.lat == null || this.confirmedLocation.lon == null) {
                    this.getLocationGPS(true);
                } else {
                    this.loadWeatherData(this.confirmedLocation.lat, this.confirmedLocation.lon);
                }
            },

            login() {
                const user = this.loginForm.user.trim();
                const password = this.loginForm.password.trim();
                if (!user || !password) {
                    this.loginError = 'Informe usuário/e-mail e senha válidos para entrar.';
                    return;
                }
                this.loginError = '';
                db.save('remembered_user', this.loginForm.remember ? user : null);
                this.enterDashboard();
            },

            loginDemo() {
                this.loginError = '';
                this.loginForm.user = 'produtor@agroclima.com';
                this.loginForm.password = 'demo1234';
                this.enterDashboard();
            },

            logout() {
                this.destroyMap();
                this.isLoggedIn = false;
                this.loginForm.password = '';
                this.weatherError = '';
                this.showLocationModal = false;
            },

            handleGlobalKeydown(event) {
                if (event.key !== 'Escape') return;
                if (this.showLocationModal) this.closeLocationModal();
                if (this.showForgotModal) this.showForgotModal = false;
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

            getStatusMeta(status) {
                switch (status) {
                    case 'bom':
                        return {
                            dotClass: 'bg-green-600',
                            badgeClass: 'bg-green-50 text-green-800 border-green-200',
                            icon: 'fa-solid fa-circle-check text-green-600',
                        };
                    case 'atencao':
                        return {
                            dotClass: 'bg-amber-500',
                            badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
                            icon: 'fa-solid fa-triangle-exclamation text-amber-600',
                        };
                    case 'critico':
                        return {
                            dotClass: 'bg-red-600',
                            badgeClass: 'bg-red-50 text-red-800 border-red-200',
                            icon: 'fa-solid fa-circle-xmark text-red-600',
                        };
                    default:
                        return {
                            dotClass: 'bg-stone-400',
                            badgeClass: 'bg-stone-100 text-stone-700 border-stone-200',
                            icon: 'fa-solid fa-circle-info text-stone-500',
                        };
                }
            },

            getStatusColor(status) {
                return this.getStatusMeta(status).dotClass;
            },
        },
    }).mount('#app');
})(window);
