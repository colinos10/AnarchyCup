// ==========================================
// CONFIGURATION GLOBALE
// ==========================================
const TOURNAMENT_SLUG = 'anarchy_cup_1';
const CHALLONGE_API_KEY = ''; 

// Si exécuté dans l'extension Twitch, renseigne ton URL de serveur publique (ngrok ou ton VPS), sinon reste en relatif
const BACKEND_API = window.location.origin.includes('twitch.tv')
    ? 'http://localhost:3000' // 👈 Remplace par ton URL publique (ex: https://ton-serveur.com) lors du déploiement
    : window.location.origin;

// ==========================================
// SYSTÈME DE TRADUCTION & I18N (15 LANGUES)
// ==========================================
const I18N = {
    "fr": {
        season: "SAISON #1",
        view_bracket: "VOIR L'ARBRE COMPLET",
        sync_live: "DONNÉES EN DIRECT DU TOURNOI",
        sync_draft_live: "MATCH & DRAFT EN DIRECT",
        sync_challonge_match: "MATCH CHALLONGE SYNCHRONISÉ",
        sync_challonge_bracket: "BRACKET CHALLONGE SYNCHRONISÉ",
        sync_challonge_teams: "ÉQUIPES CHALLONGE CHARGÉES",
        sync_offline: "HORS LIGNE",
        sync_lost: "CONNEXION PERDUE",
        team_blue: "BLEU",
        team_red: "ROUGE",
        bans_label: "BANS",
        next_match: "MATCH SUIVANT",
        loading_maps: "Chargement du map pool...",
        loading_tournament: "Chargement du tournoi...",
        loading_teams: "Chargement des équipes...",
        no_matches: "Aucun match disponible.",
        no_teams: "Aucune équipe inscrite.",
        err_bracket: "Impossible de charger le Bracket.",
        err_teams: "Impossible de charger les équipes.",
        mvp_title: "⭐ MVP DE LA MANCHE",
        stat_dmg: "DÉGÂTS",
        stat_heal: "SOINS",
        global_comp: "COMPARAISON GLOBALE",
        stat_kills: "ÉLIMINATIONS",
        stat_total_dmg: "DÉGÂTS TOTAUX",
        casters_title: "L'ÉQUIPE DU CAST",
        role_caster: "COMMENTATEUR",
        role_analyst: "ANALYSTE / CO-CAST",
        tab_match: "Match & Draft",
        tab_maps: "Map Pool & Veto",
        tab_stats: "Stats & MVP",
        tab_bracket: "Bracket",
        tab_rosters: "Rosters & Équipes",
        tab_casters: "Casters",
        turn: "TOUR",
        waiting: "En attente...",
        veto_done: "🏆 VETO TERMINÉ",
        status_ban: "✕ BAN",
        status_pick: "✓ PICK",
        status_decider: "👑 DÉCIDEUR",
        round_prefix: "ROUND",
        loser_round_prefix: "LOSER ROUND",
        official_reg: "Inscrit Officiel",
        maps: {
            'Ascension Peak': "Pic de l'Ascension", 'Bazaar': 'Bazar', 'Brightmarsh': 'Marais Brumeux',
            'Fish Market': 'Marché aux Poissons', 'Frog Isle': 'Île aux Grenouilles', 'Frozen Guard': 'Garde Glacée',
            'Ice Mines': 'Mines de Glace', 'Jaguar Falls': 'Chutes du Jaguar', 'Serpent Beach': 'Plage des Serpents',
            'Shattered Desert': 'Désert Déchiré', 'Splitstone Quarry': 'Carrière de Pierres Clivées',
            'Stone Keep': 'Donjon de Pierre', 'Timber Mill': 'Scierie', "Warder's Gate": 'Porte des Gardiens'
        }
    },
    "en": {
        season: "SEASON #1",
        view_bracket: "VIEW FULL BRACKET",
        sync_live: "LIVE TOURNAMENT DATA",
        sync_draft_live: "LIVE MATCH & DRAFT",
        sync_challonge_match: "CHALLONGE MATCH SYNCED",
        sync_challonge_bracket: "CHALLONGE BRACKET SYNCED",
        sync_challonge_teams: "CHALLONGE TEAMS LOADED",
        sync_offline: "OFFLINE",
        sync_lost: "CONNECTION LOST",
        team_blue: "BLUE",
        team_red: "RED",
        bans_label: "BANS",
        next_match: "NEXT MATCH",
        loading_maps: "Loading map pool...",
        loading_tournament: "Loading tournament...",
        loading_teams: "Loading rosters...",
        no_matches: "No matches available.",
        no_teams: "No teams registered.",
        err_bracket: "Unable to load bracket.",
        err_teams: "Unable to load teams.",
        mvp_title: "⭐ ROUND MVP",
        stat_dmg: "DAMAGE",
        stat_heal: "HEALING",
        global_comp: "GLOBAL COMPARISON",
        stat_kills: "ELIMINATIONS",
        stat_total_dmg: "TOTAL DAMAGE",
        casters_title: "BROADCAST TALENT",
        role_caster: "CASTER",
        role_analyst: "ANALYST / CO-HOST",
        tab_match: "Match & Draft",
        tab_maps: "Map Pool & Veto",
        tab_stats: "Stats & MVP",
        tab_bracket: "Bracket",
        tab_rosters: "Rosters & Teams",
        tab_casters: "Casters",
        turn: "TURN",
        waiting: "Waiting...",
        veto_done: "🏆 VETO FINISHED",
        status_ban: "✕ BAN",
        status_pick: "✓ PICK",
        status_decider: "👑 DECIDER",
        round_prefix: "ROUND",
        loser_round_prefix: "LOSER ROUND",
        official_reg: "Official Entry",
        maps: {
            'Ascension Peak': 'Ascension Peak', 'Bazaar': 'Bazar', 'Brightmarsh': 'Brightmarsh',
            'Fish Market': 'Fish Market', 'Frog Isle': 'Frog Isle', 'Frozen Guard': 'Frozen Guard',
            'Ice Mines': 'Ice Mines', 'Jaguar Falls': 'Jaguar Falls', 'Serpent Beach': 'Serpent Beach',
            'Shattered Desert': 'Shattered Desert', 'Splitstone Quarry': 'Splitstone Quarry',
            'Stone Keep': 'Stone Keep', 'Timber Mill': 'Timber Mill', "Warder's Gate": "Warder's Gate"
        }
    },
    "de": {
        season: "SAISON #1",
        view_bracket: "VOLLSTÄNDIGEN TURNIERBAUM ANZEIGEN",
        sync_live: "LIVE-TURNIERDATEN",
        sync_draft_live: "LIVE MATCH & DRAFT",
        sync_challonge_match: "CHALLONGE MATCH SYNCHRONISIERT",
        sync_challonge_bracket: "CHALLONGE BRACKET SYNCHRONISIERT",
        sync_challonge_teams: "CHALLONGE TEAMS GELADEN",
        sync_offline: "OFFLINE",
        sync_lost: "VERBINDUNG VERLOREN",
        team_blue: "BLAU",
        team_red: "ROT",
        bans_label: "SPERREN",
        next_match: "NÄCHSTES SPIEL",
        loading_maps: "Kartenpool wird geladen...",
        loading_tournament: "Turnier wird geladen...",
        loading_teams: "Teams werden geladen...",
        no_matches: "Keine Spiele verfügbar.",
        no_teams: "Keine Teams registriert.",
        err_bracket: "Turnierbaum konnte nicht geladen werden.",
        err_teams: "Teams konnten nicht geladen werden.",
        mvp_title: "⭐ RUNDEN-MVP",
        stat_dmg: "SCHADEN",
        stat_heal: "HEILUNG",
        global_comp: "GESAMTVERGLEICH",
        stat_kills: "ELIMINIERUNGEN",
        stat_total_dmg: "GESAMTSCHADEN",
        casters_title: "MODERATOREN-TEAM",
        role_caster: "KOMMENTATOR",
        role_analyst: "ANALYST / CO-CAST",
        tab_match: "Match & Draft",
        tab_maps: "Kartenpool & Veto",
        tab_stats: "Statistiken & MVP",
        tab_bracket: "Turnierbaum",
        tab_rosters: "Kader & Teams",
        tab_casters: "Caster",
        turn: "ZUG",
        waiting: "Warten...",
        veto_done: "🏆 VETO BEENDET",
        status_ban: "✕ BAN",
        status_pick: "✓ PICK",
        status_decider: "👑 ENTSCHEIDUNG",
        round_prefix: "RUNDE",
        loser_round_prefix: "LOSER RUNDE",
        official_reg: "Offiziell Registriert",
        maps: {
            'Ascension Peak': 'Himmelsspitze', 'Bazaar': 'Basar', 'Brightmarsh': 'Lichtmoor',
            'Fish Market': 'Fischmarkt', 'Frog Isle': 'Froschinsel', 'Frozen Guard': 'Frostwacht',
            'Ice Mines': 'Eisminen', 'Jaguar Falls': 'Jaguarfälle', 'Serpent Beach': 'Schlangenstrand',
            'Shattered Desert': 'Zersplitterte Wüste', 'Splitstone Quarry': 'Spaltsteinbruch',
            'Stone Keep': 'Steinburg', 'Timber Mill': 'Sägewerk', "Warder's Gate": 'Wächtertor'
        }
    },
    "it": {
        season: "STAGIONE #1",
        view_bracket: "VEDI TABELLONE COMPLETO",
        sync_live: "DATI TORNEO IN DIRETTA",
        sync_draft_live: "PARTITA E DRAFT IN DIRETTA",
        sync_challonge_match: "PARTITA CHALLONGE SINCRONIZZATA",
        sync_challonge_bracket: "TABELLONE CHALLONGE SINCRONIZZATO",
        sync_challonge_teams: "SQUADRE CHALLONGE CARICATE",
        sync_offline: "OFFLINE",
        sync_lost: "CONNESSIONE PERDUTA",
        team_blue: "BLU",
        team_red: "ROSSO",
        bans_label: "BAN",
        next_match: "PROSSIMA PARTITA",
        loading_maps: "Caricamento map pool...",
        loading_tournament: "Caricamento torneo...",
        loading_teams: "Caricamento squadre...",
        no_matches: "Nessuna partita disponibile.",
        no_teams: "Nessuna squadra iscritta.",
        err_bracket: "Impossibile caricare il tabellone.",
        err_teams: "Impossibile caricare le squadre.",
        mvp_title: "⭐ MVP DEL ROUND",
        stat_dmg: "DANNI",
        stat_heal: "CURA",
        global_comp: "CONFRONTO GENERALE",
        stat_kills: "ELIMINAZIONI",
        stat_total_dmg: "DANNI TOTALI",
        casters_title: "TEAM DI TELECRONACA",
        role_caster: "TELECRONISTA",
        role_analyst: "ANALISTA / CO-CAST",
        tab_match: "Partita e Draft",
        tab_maps: "Mappe & Veto",
        tab_stats: "Statistiche & MVP",
        tab_bracket: "Tabellone",
        tab_rosters: "Roster & Squadre",
        tab_casters: "Telecronisti",
        turn: "TURNO",
        waiting: "In attesa...",
        veto_done: "🏆 VETO COMPLETATO",
        status_ban: "✕ BAN",
        status_pick: "✓ SCELTA",
        status_decider: "👑 DECISIVA",
        round_prefix: "ROUND",
        loser_round_prefix: "LOSER ROUND",
        official_reg: "Iscritto Ufficiale",
        maps: {
            'Ascension Peak': "Picco dell'Ascensione", 'Bazaar': 'Bazar', 'Brightmarsh': 'Palude Luminosa',
            'Fish Market': 'Mercato del Pesce', 'Frog Isle': 'Isola delle Rane', 'Frozen Guard': 'Guardia Gelata',
            'Ice Mines': 'Miniere di Ghiaccio', 'Jaguar Falls': 'Cascate del Giaguaro', 'Serpent Beach': 'Spiaggia del Serpente',
            'Shattered Desert': 'Deserto Infranto', 'Splitstone Quarry': 'Cava di Pietraspaccata',
            'Stone Keep': 'Fortezza di Pietra', 'Timber Mill': 'Segheria', "Warder's Gate": 'Cancello del Guardiano'
        }
    },
    "es-es": {
        season: "TEMPORADA #1",
        view_bracket: "VER CUADRO COMPLETO",
        sync_live: "DATOS EN DIRECTO DEL TORNEO",
        sync_draft_live: "PARTIDA Y DRAFT EN DIRECTO",
        sync_challonge_match: "PARTIDA CHALLONGE SINCRONIZADA",
        sync_challonge_bracket: "CUADRO CHALLONGE SINCRONIZADO",
        sync_challonge_teams: "EQUIPOS CHALLONGE CARGADOS",
        sync_offline: "DESCONECTADO",
        sync_lost: "CONEXIÓN PERDIDA",
        team_blue: "AZUL",
        team_red: "ROJO",
        bans_label: "BLOQUEOS",
        next_match: "SIGUIENTE PARTIDA",
        loading_maps: "Cargando selección de mapas...",
        loading_tournament: "Cargando torneo...",
        loading_teams: "Cargando equipos...",
        no_matches: "No hay partidas disponibles.",
        no_teams: "No hay equipos registrados.",
        err_bracket: "No se pudo cargar el cuadro.",
        err_teams: "No se pudieron cargar los equipos.",
        mvp_title: "⭐ MVP DE LA RONDA",
        stat_dmg: "DAÑO",
        stat_heal: "CURACIÓN",
        global_comp: "COMPARACIÓN GLOBAL",
        stat_kills: "ELIMINACIONES",
        stat_total_dmg: "DAÑO TOTAL",
        casters_title: "EQUIPO DE RETRANSMISIÓN",
        role_caster: "COMENTARISTA",
        role_analyst: "ANALISTA / CO-CASTER",
        tab_match: "Partida y Fase de Selección",
        tab_maps: "Mapas y Veto",
        tab_stats: "Estadísticas y MVP",
        tab_bracket: "Cuadro",
        tab_rosters: "Plantillas y Equipos",
        tab_casters: "Comentaristas",
        turn: "TURNO",
        waiting: "En espera...",
        veto_done: "🏆 VETO FINALIZADO",
        status_ban: "✕ BAN",
        status_pick: "✓ ELECCIÓN",
        status_decider: "👑 DEFINITIVO",
        round_prefix: "RONDA",
        loser_round_prefix: "RONDA DE PERDEDORES",
        official_reg: "Inscrito Oficial",
        maps: {
            'Ascension Peak': 'Pico de la Ascensión', 'Bazaar': 'Bazar', 'Brightmarsh': 'Pantano Luminoso',
            'Fish Market': 'Mercado Pesquero', 'Frog Isle': 'Isla de las Ranas', 'Frozen Guard': 'Guardia Helada',
            'Ice Mines': 'Minas de Hielo', 'Jaguar Falls': 'Cascadas del Jaguar', 'Serpent Beach': 'Playa de la Serpiente',
            'Shattered Desert': 'Desierto Fragmentado', 'Splitstone Quarry': 'Cantera Rocapartida',
            'Stone Keep': 'Torreón de Piedra', 'Timber Mill': 'Aserradero', "Warder's Gate": 'Puerta de la Guardiana'
        }
    },
    "es-latam": {
        season: "TEMPORADA #1",
        view_bracket: "VER BRACKET COMPLETO",
        sync_live: "DATOS EN VIVO DEL TORNEO",
        sync_draft_live: "PARTIDA Y DRAFT EN VIVO",
        sync_challonge_match: "PARTIDA CHALLONGE SINCRONIZADA",
        sync_challonge_bracket: "BRACKET CHALLONGE SINCRONIZADO",
        sync_challonge_teams: "EQUIPOS CHALLONGE CARGADOS",
        sync_offline: "DESCONECTADO",
        sync_lost: "CONEXIÓN PERDIDA",
        team_blue: "AZUL",
        team_red: "ROJO",
        bans_label: "BANEOS",
        next_match: "SIGUIENTE PARTIDA",
        loading_maps: "Cargando selección de mapas...",
        loading_tournament: "Cargando torneo...",
        loading_teams: "Cargando equipos...",
        no_matches: "Sin partidas disponibles.",
        no_teams: "Sin equipos registrados.",
        err_bracket: "No se pudo cargar el bracket.",
        err_teams: "No se pudieron cargar los equipos.",
        mvp_title: "⭐ MVP DE LA RONDA",
        stat_dmg: "DAÑO",
        stat_heal: "CURACIÓN",
        global_comp: "COMPARACIÓN GLOBAL",
        stat_kills: "ELIMINACIONES",
        stat_total_dmg: "DAÑO TOTAL",
        casters_title: "EQUIPO DE TALENTO",
        role_caster: "CASTER",
        role_analyst: "ANALISTA / CO-CASTER",
        tab_match: "Match y Draft",
        tab_maps: "Map Pool y Veto",
        tab_stats: "Estadísticas y MVP",
        tab_bracket: "Bracket",
        tab_rosters: "Rosters y Equipos",
        tab_casters: "Casters",
        turn: "TURNO",
        waiting: "En espera...",
        veto_done: "🏆 VETO COMPLETADO",
        status_ban: "✕ BAN",
        status_pick: "✓ PICK",
        status_decider: "👑 DESEMPATE",
        round_prefix: "RONDA",
        loser_round_prefix: "RONDA DE PERDEDORES",
        official_reg: "Inscrito Oficial",
        maps: {
            'Ascension Peak': 'Cima de la Ascensión', 'Bazaar': 'Bazar', 'Brightmarsh': 'Pantano Brillante',
            'Fish Market': 'Mercado Pesquero', 'Frog Isle': 'Isla Rana', 'Frozen Guard': 'Guardia Congelada',
            'Ice Mines': 'Minas de Hielo', 'Jaguar Falls': 'Cascadas del Jaguar', 'Serpent Beach': 'Playa Serpiente',
            'Shattered Desert': 'Desierto Fragmentado', 'Splitstone Quarry': 'Cantera Rocapartida',
            'Stone Keep': 'Castillo de Piedra', 'Timber Mill': 'Aserradero', "Warder's Gate": 'Puerta del Guardián'
        }
    },
    "pt-br": {
        season: "TEMPORADA #1",
        view_bracket: "VER CHAVE COMPLETA",
        sync_live: "DADOS AO VIVO DO TORNEIO",
        sync_draft_live: "PARTIDA E DRAFT AO VIVO",
        sync_challonge_match: "PARTIDA CHALLONGE SINCRONIZADA",
        sync_challonge_bracket: "CHAVE CHALLONGE SINCRONIZADA",
        sync_challonge_teams: "EQUIPES CHALLONGE CARREGADAS",
        sync_offline: "OFFLINE",
        sync_lost: "CONEXÃO PERDIDA",
        team_blue: "AZUL",
        team_red: "VERMELHO",
        bans_label: "BANIMENTOS",
        next_match: "PRÓXIMA PARTIDA",
        loading_maps: "Carregando mapas...",
        loading_tournament: "Carregando torneio...",
        loading_teams: "Carregando equipes...",
        no_matches: "Nenhuma partida disponível.",
        no_teams: "Nenhuma equipe inscrita.",
        err_bracket: "Não foi possível carregar a chave.",
        err_teams: "Não foi possível carregar as equipes.",
        mvp_title: "⭐ MVP DA RODADA",
        stat_dmg: "DANO",
        stat_heal: "CURA",
        global_comp: "COMPARAÇÃO GERAL",
        stat_kills: "ELIMINAÇÕES",
        stat_total_dmg: "DANO TOTAL",
        casters_title: "EQUIPE DE TRANSMISSÃO",
        role_caster: "NARRADOR",
        role_analyst: "ANALISTA / CO-CASTER",
        tab_match: "Partida e Draft",
        tab_maps: "Mapas e Veto",
        tab_stats: "Estatísticas e MVP",
        tab_bracket: "Chave",
        tab_rosters: "Escalações e Equipes",
        tab_casters: "Narradores",
        turn: "TURNO",
        waiting: "Aguardando...",
        veto_done: "🏆 VETO CONCLUÍDO",
        status_ban: "✕ BAN",
        status_pick: "✓ ESCOLHA",
        status_decider: "👑 DECISIVO",
        round_prefix: "RODADA",
        loser_round_prefix: "RODADA INFERIOR",
        official_reg: "Inscrito Oficial",
        maps: {
            'Ascension Peak': 'Pico da Ascensão', 'Bazaar': 'Bazar', 'Brightmarsh': 'Brejo Brilhante',
            'Fish Market': 'Mercado de Peixe', 'Frog Isle': 'Ilha dos Sapos', 'Frozen Guard': 'Guarda Congelada',
            'Ice Mines': 'Minas de Gelo', 'Jaguar Falls': 'Quedas do Onça', 'Serpent Beach': 'Praia da Serpente',
            'Shattered Desert': 'Deserto Dilacerado', 'Splitstone Quarry': 'Pedreira de Rocha Partida',
            'Stone Keep': 'Fortaleza de Pedra', 'Timber Mill': 'Serraria', "Warder's Gate": 'Portão da Sentinela'
        }
    },
    "pt-pt": {
        season: "TEMPORADA #1",
        view_bracket: "VER QUADRO COMPLETO",
        sync_live: "DADOS EM DIRETO DO TORNEIO",
        sync_draft_live: "PARTIDA E DRAFT EM DIRETO",
        sync_challonge_match: "PARTIDA CHALLONGE SINCRONIZADA",
        sync_challonge_bracket: "QUADRO CHALLONGE SINCRONIZADO",
        sync_challonge_teams: "EQUIPAS CHALLONGE CARREGADAS",
        sync_offline: "OFFLINE",
        sync_lost: "LIGAÇÃO PERDIDA",
        team_blue: "AZUL",
        team_red: "VERMELHO",
        bans_label: "BANS",
        next_match: "PRÓXIMA PARTIDA",
        loading_maps: "A carregar mapas...",
        loading_tournament: "A carregar torneio...",
        loading_teams: "A carregar equipas...",
        no_matches: "Nenhuma partida disponível.",
        no_teams: "Nenhuma equipa registada.",
        err_bracket: "Não foi possível carregar o quadro.",
        err_teams: "Não foi possível carregar as equipas.",
        mvp_title: "⭐ MVP DA RONDA",
        stat_dmg: "DANO",
        stat_heal: "CURA",
        global_comp: "COMPARAÇÃO GERAL",
        stat_kills: "ELIMINAÇÕES",
        stat_total_dmg: "DANO TOTAL",
        casters_title: "EQUIPA DE COMENTÁRIO",
        role_caster: "COMENTADOR",
        role_analyst: "ANALISTA / CO-CASTER",
        tab_match: "Partida e Seleção",
        tab_maps: "Mapas e Veto",
        tab_stats: "Estatísticas e MVP",
        tab_bracket: "Quadro",
        tab_rosters: "Plantéis e Equipas",
        tab_casters: "Comentadores",
        turn: "TURNO",
        waiting: "Em espera...",
        veto_done: "🏆 VETO CONCLUÍDO",
        status_ban: "✕ BAN",
        status_pick: "✓ ESCOLHA",
        status_decider: "👑 DECISIVO",
        round_prefix: "RONDA",
        loser_round_prefix: "RONDA DE DERROTADOS",
        official_reg: "Inscrito Oficial",
        maps: {
            'Ascension Peak': 'Pico da Ascensão', 'Bazaar': 'Bazar', 'Brightmarsh': 'Pântano Luminoso',
            'Fish Market': 'Mercado do Peixe', 'Frog Isle': 'Ilha dos Sapos', 'Frozen Guard': 'Guarda Gelada',
            'Ice Mines': 'Minas de Gelo', 'Jaguar Falls': 'Cascatas do Jaguar', 'Serpent Beach': 'Praia da Serpente',
            'Shattered Desert': 'Deserto Fragmentado', 'Splitstone Quarry': 'Pedreira de Pedra Rachada',
            'Stone Keep': 'Fortaleza de Pedra', 'Timber Mill': 'Serradura', "Warder's Gate": 'Portão dos Guardiões'
        }
    },
    "pl": {
        season: "SEZON #1",
        view_bracket: "ZOBACZ DRABINKĘ",
        sync_live: "DANE NA ŻYWO Z TURNIEJU",
        sync_draft_live: "MECZ I FAZA WYBORU NA ŻYWO",
        sync_challonge_match: "MECZ CHALLONGE ZSYNCHRONIZOWANY",
        sync_challonge_bracket: "DRABINKA CHALLONGE ZSYNCHRONIZOWANA",
        sync_challonge_teams: "DRUŻYNY CHALLONGE ZAŁADOWANE",
        sync_offline: "OFFLINE",
        sync_lost: "POŁĄCZENIE PRZERWANE",
        team_blue: "NIEBIESCY",
        team_red: "CZERWONI",
        bans_label: "BANY",
        next_match: "NASTĘPNY MECZ",
        loading_maps: "Ładowanie puli map...",
        loading_tournament: "Ładowanie turnieju...",
        loading_teams: "Ładowanie drużyn...",
        no_matches: "Brak dostępnych meczów.",
        no_teams: "Brak zarejestrowanych drużyn.",
        err_bracket: "Nie udało się załadować drabinki.",
        err_teams: "Nie udało się załadować drużyn.",
        mvp_title: "⭐ MVP RUNDY",
        stat_dmg: "OBRAŻENIA",
        stat_heal: "LECZENIE",
        global_comp: "PORÓWNANIE OGÓLNE",
        stat_kills: "ZABÓJSTWA",
        stat_total_dmg: "ŁĄCZNE OBRAŻENIA",
        casters_title: "EKIPA KOMENTATORSKA",
        role_caster: "KOMENTATOR",
        role_analyst: "ANALITYK / WSPÓŁPROWADZĄCY",
        tab_match: "Mecz i Wybór",
        tab_maps: "Pula Map i Weto",
        tab_stats: "Statystyki i MVP",
        tab_bracket: "Drabinka",
        tab_rosters: "Składy i Drużyny",
        tab_casters: "Komentatorzy",
        turn: "RUCH",
        waiting: "Oczekiwanie...",
        veto_done: "🏆 WETO ZAKOŃCZONE",
        status_ban: "✕ BAN",
        status_pick: "✓ WYBÓR",
        status_decider: "👑 DECYDUJĄCA",
        round_prefix: "RUNDA",
        loser_round_prefix: "DRABINKA PRZEGRANYCH",
        official_reg: "Oficjalny Uczestnik",
        maps: {
            'Ascension Peak': 'Szczyt Wniebowstąpienia', 'Bazaar': 'Bazar', 'Brightmarsh': 'Świetliste Bagno',
            'Fish Market': 'Targ Rybny', 'Frog Isle': 'Żabia Wyspa', 'Frozen Guard': 'Mroźna Straż',
            'Ice Mines': 'Lodowe Kopalnie', 'Jaguar Falls': 'Wodospady Jaguara', 'Serpent Beach': 'Wężowa Plaża',
            'Shattered Desert': 'Strzaskana Pustynia', 'Splitstone Quarry': 'Kamieniołom Rozłupanego Kamienia',
            'Stone Keep': 'Kamienna Twierdza', 'Timber Mill': 'Tartak', "Warder's Gate": 'Brama Strażników'
        }
    },
    "ru": {
        season: "СЕЗОН #1",
        view_bracket: "ПОЛНАЯ СЕТКА ТУРНИРА",
        sync_live: "ПРЯМЫЕ ДАННЫЕ ТУРНИРА",
        sync_draft_live: "МАТЧ И ДРАФТ В ПРЯМОМ ЭФИРЕ",
        sync_challonge_match: "МАТЧ CHALLONGE СИНХРОНИЗИРОВАН",
        sync_challonge_bracket: "СЕТКА CHALLONGE СИНХРОНИЗИРОВАНА",
        sync_challonge_teams: "КОМАНДЫ CHALLONGE ЗАГРУЖЕНЫ",
        sync_offline: "ОФЛАЙН",
        sync_lost: "СВЯЗЬ ПОТЕРЯНА",
        team_blue: "СИНИЕ",
        team_red: "КРАСНЫЕ",
        bans_label: "БАНЫ",
        next_match: "СЛЕДУЮЩИЙ МАТЧ",
        loading_maps: "Загрузка пула карт...",
        loading_tournament: "Загрузка турнира...",
        loading_teams: "Загрузка команд...",
        no_matches: "Нет доступных матчей.",
        no_teams: "Нет зарегистрированных команд.",
        err_bracket: "Не удалось загрузить сетку.",
        err_teams: "Не удалось загрузить команды.",
        mvp_title: "⭐ MVP РАУНДА",
        stat_dmg: "УРОН",
        stat_heal: "ИСЦЕЛЕНИЕ",
        global_comp: "ОБЩЕЕ СРАВНЕНИЕ",
        stat_kills: "УБИЙСТВА",
        stat_total_dmg: "ОБЩИЙ УРОН",
        casters_title: "КОМАНДА ТРАНСЛЯЦИИ",
        role_caster: "КОММЕНТАТОР",
        role_analyst: "АНАЛИТИК / СО-ВЕДУЩИЙ",
        tab_match: "Матч и Драфт",
        tab_maps: "Пул карт и Вето",
        tab_stats: "Статистика и MVP",
        tab_bracket: "Сетка",
        tab_rosters: "Составы и Команды",
        tab_casters: "Комментаторы",
        turn: "ХОД",
        waiting: "В ожидании...",
        veto_done: "🏆 ВЕТО ЗАВЕРШЕНО",
        status_ban: "✕ БАН",
        status_pick: "✓ ПИК",
        status_decider: "👑 ДЕСАЙДЕР",
        round_prefix: "РАУНД",
        loser_round_prefix: "СЕТКА ЛУЗЕРОВ",
        official_reg: "Официальный Участник",
        maps: {
            'Ascension Peak': 'Пик Вознесения', 'Bazaar': 'Базар', 'Brightmarsh': 'Яркое Болото',
            'Fish Market': 'Рыбный Рынок', 'Frog Isle': 'Остров Лягушек', 'Frozen Guard': 'Ледяная Стража',
            'Ice Mines': 'Ледяные Шахты', 'Jaguar Falls': 'Водопад Ягуара', 'Serpent Beach': 'Змеиный Пляж',
            'Shattered Desert': 'Расколотая Пустыня', 'Splitstone Quarry': 'Каменоломня',
            'Stone Keep': 'Каменная Крепость', 'Timber Mill': 'Лесопилка', "Warder's Gate": 'Врата Стражей'
        }
    },
    "tr": {
        season: "SEZON #1",
        view_bracket: "TÜM EŞLEŞMELERİ GÖR",
        sync_live: "CANLI TURNUVA VERİLERİ",
        sync_draft_live: "CANLI MAÇ VE SEÇİM",
        sync_challonge_match: "CHALLONGE MAÇI SENKRONİZE",
        sync_challonge_bracket: "CHALLONGE AĞACI SENKRONİZE",
        sync_challonge_teams: "CHALLONGE TAKIMLARI YÜKLENDİ",
        sync_offline: "ÇEVRİMDIŞI",
        sync_lost: "BAĞLANTI KESİLDİ",
        team_blue: "MAVİ",
        team_red: "KIRMIZI",
        bans_label: "YASAKLAMALAR",
        next_match: "SIRADAKİ MAÇ",
        loading_maps: "Harita havuzu yükleniyor...",
        loading_tournament: "Turnuva yükleniyor...",
        loading_teams: "Takımlar yükleniyor...",
        no_matches: "Mevcut maç yok.",
        no_teams: "Kayıtlı takım yok.",
        err_bracket: "Eşleşme ağacı yüklenemedi.",
        err_teams: "Takımlar yüklenemedi.",
        mvp_title: "⭐ RAUNDUN MVP'Sİ",
        stat_dmg: "HASAR",
        stat_heal: "İYİLEŞTİRME",
        global_comp: "GENEL KARŞILAŞTIRMA",
        stat_kills: "SKORLAR",
        stat_total_dmg: "TOPLAM HASAR",
        casters_title: "YAYIN EKİBİ",
        role_caster: "SPİKER",
        role_analyst: "ANALİST / YORUMCU",
        tab_match: "Maç ve Seçim",
        tab_maps: "Harita Havuzu ve Veto",
        tab_stats: "İstatistikler ve MVP",
        tab_bracket: "Eşleşme Ağacı",
        tab_rosters: "Kadro ve Takımlar",
        tab_casters: "Sunucular",
        turn: "SIRA",
        waiting: "Bekleniyor...",
        veto_done: "🏆 VETO TAMAMLANDI",
        status_ban: "✕ YASAK",
        status_pick: "✓ SEÇİM",
        status_decider: "👑 KARAR HARİTASI",
        round_prefix: "TUR",
        loser_round_prefix: "KAYBEDENLER TURU",
        official_reg: "Resmi Kayıt",
        maps: {
            'Ascension Peak': 'Yükseliş Zirvesi', 'Bazaar': 'Pazar', 'Brightmarsh': 'Aydınlık Bataklık',
            'Fish Market': 'Balık Pazarı', 'Frog Isle': 'Kurbağa Adası', 'Frozen Guard': 'Donmuş Muhafız',
            'Ice Mines': 'Buz Madenleri', 'Jaguar Falls': 'Jaguar Şelalesi', 'Serpent Beach': 'Yılan Sahili',
            'Shattered Desert': 'Parçalanmış Çöl', 'Splitstone Quarry': 'Yarıktaş Ocağı',
            'Stone Keep': 'Taş Hisar', 'Timber Mill': 'Kereste Fabrikası', "Warder's Gate": 'Muhafız Kapısı'
        }
    },
    "ja": {
        season: "シーズン #1",
        view_bracket: "トーナメント表を見る",
        sync_live: "トーナメント ライブデータ",
        sync_draft_live: "ライブ試合＆ドラフト",
        sync_challonge_match: "CHALLONGE試合 同期完了",
        sync_challonge_bracket: "CHALLONGEトーナメント 同期完了",
        sync_challonge_teams: "CHALLONGEチーム 読み込み完了",
        sync_offline: "オフライン",
        sync_lost: "接続が切断されました",
        team_blue: "ブルー",
        team_red: "レッド",
        bans_label: "BAN",
        next_match: "次の試合",
        loading_maps: "マッププールを読み込み中...",
        loading_tournament: "トーナメントを読み込み中...",
        loading_teams: "チームを読み込み中...",
        no_matches: "利用可能な試合がありません。",
        no_teams: "登録されたチームはありません。",
        err_bracket: "トーナメント表を読み込めませんでした。",
        err_teams: "チーム情報を読み込めませんでした。",
        mvp_title: "⭐ ラウンド MVP",
        stat_dmg: "ダメージ",
        stat_heal: "回復",
        global_comp: "総合比較",
        stat_kills: "キル数",
        stat_total_dmg: "総ダメージ",
        casters_title: "実況・解説チーム",
        role_caster: "実況",
        role_analyst: "解説 / アナリスト",
        tab_match: "試合 ＆ ドラフト",
        tab_maps: "マッププール ＆ BAN/PICK",
        tab_stats: "戦績 ＆ MVP",
        tab_bracket: "トーナメント表",
        tab_rosters: "ロスター ＆ チーム",
        tab_casters: "実況陣",
        turn: "ターン",
        waiting: "待機中...",
        veto_done: "🏆 マップ決定",
        status_ban: "✕ BAN",
        status_pick: "✓ PICK",
        status_decider: "👑 決定マップ",
        round_prefix: "ラウンド",
        loser_round_prefix: "敗者復活ラウンド",
        official_reg: "公式登録",
        maps: {
            'Ascension Peak': '天昇の頂', 'Bazaar': 'バザール', 'Brightmarsh': '光の沼地',
            'Fish Market': '魚市場', 'Frog Isle': 'カエルの島', 'Frozen Guard': '凍結の番人',
            'Ice Mines': '氷の鉱山', 'Jaguar Falls': 'ジャガーの滝', 'Serpent Beach': '蛇の浜辺',
            'Shattered Desert': '砕かれた砂漠', 'Splitstone Quarry': '割石採石場',
            'Stone Keep': '石の砦', 'Timber Mill': '製材所', "Warder's Gate": '番人の門'
        }
    },
    "ko": {
        season: "시즌 #1",
        view_bracket: "전체 대진표 보기",
        sync_live: "실시간 토너먼트 데이터",
        sync_draft_live: "실시간 경기 & 밴픽",
        sync_challonge_match: "CHALLONGE 경기 동기화됨",
        sync_challonge_bracket: "CHALLONGE 대진표 동기화됨",
        sync_challonge_teams: "CHALLONGE 팀 로드됨",
        sync_offline: "오프라인",
        sync_lost: "연결 끊김",
        team_blue: "블루",
        team_red: "레드",
        bans_label: "밴",
        next_match: "다음 경기",
        loading_maps: "맵 풀 불러오는 중...",
        loading_tournament: "토너먼트 불러오는 중...",
        loading_teams: "팀 목록 불러오는 중...",
        no_matches: "예정된 경기가 없습니다.",
        no_teams: "등록된 팀이 없습니다.",
        err_bracket: "대진표를 불러올 수 없습니다.",
        err_teams: "팀 정보를 불러올 수 없습니다.",
        mvp_title: "⭐ 라운드 MVP",
        stat_dmg: "피해량",
        stat_heal: "치유량",
        global_comp: "종합 비교",
        stat_kills: "처치",
        stat_total_dmg: "총 피해량",
        casters_title: "중계진",
        role_caster: "캐스터",
        role_analyst: "해설 / 분석가",
        tab_match: "경기 및 밴픽",
        tab_maps: "맵 풀 & 밴픽",
        tab_stats: "통계 및 MVP",
        tab_bracket: "대진표",
        tab_rosters: "로스터 및 팀",
        tab_casters: "중계진",
        turn: "차례",
        waiting: "대기 중...",
        veto_done: "🏆 맵 선택 완료",
        status_ban: "✕ 밴",
        status_pick: "✓ 픽",
        status_decider: "👑 결정전 맵",
        round_prefix: "라운드",
        loser_round_prefix: "패자조 라운드",
        official_reg: "공식 등록",
        maps: {
            'Ascension Peak': '승천의 봉우리', 'Bazaar': '바자르', 'Brightmarsh': '빛나는 늪',
            'Fish Market': '어시장', 'Frog Isle': '개구리 섬', 'Frozen Guard': '얼어붙은 경비대',
            'Ice Mines': '얼음 광산', 'Jaguar Falls': '재규어 폭포', 'Serpent Beach': '뱀 해변',
            'Shattered Desert': '산산조각 난 사막', 'Splitstone Quarry': '쪼개진 돌 채석장',
            'Stone Keep': '돌 요새', 'Timber Mill': '제재소', "Warder's Gate": '감시자의 문'
        }
    },
    "zh-cn": {
        season: "第 1 赛季",
        view_bracket: "查看完整赛程",
        sync_live: "实时比赛数据",
        sync_draft_live: "实时比赛与选人",
        sync_challonge_match: "CHALLONGE 比赛已同步",
        sync_challonge_bracket: "CHALLONGE 赛程表已同步",
        sync_challonge_teams: "CHALLONGE 战队已加载",
        sync_offline: "离线",
        sync_lost: "连接中断",
        team_blue: "蓝队",
        team_red: "红队",
        bans_label: "禁用",
        next_match: "下一场比赛",
        loading_maps: "正在加载地图池...",
        loading_tournament: "正在加载比赛...",
        loading_teams: "正在加载队伍...",
        no_matches: "暂无比赛。",
        no_teams: "暂无报名队伍。",
        err_bracket: "无法加载赛程表。",
        err_teams: "无法加载队伍信息。",
        mvp_title: "⭐ 本局 MVP",
        stat_dmg: "伤害",
        stat_heal: "治疗",
        global_comp: "总体数据对比",
        stat_kills: "击杀",
        stat_total_dmg: "总伤害",
        casters_title: "解说团队",
        role_caster: "解说",
        role_analyst: "分析师 / 嘉宾",
        tab_match: "比赛与选人",
        tab_maps: "地图池与禁用",
        tab_stats: "数据与 MVP",
        tab_bracket: "赛程表",
        tab_rosters: "战队阵容",
        tab_casters: "解说席",
        turn: "当前轮次",
        waiting: "等待中...",
        veto_done: "🏆 选图完成",
        status_ban: "✕ 禁用",
        status_pick: "✓ 选择",
        status_decider: "👑 决胜图",
        round_prefix: "第",
        loser_round_prefix: "败者组第",
        official_reg: "正式报名",
        maps: {
            'Ascension Peak': '飞升峰', 'Bazaar': '集市', 'Brightmarsh': '明亮沼泽',
            'Fish Market': '鱼市', 'Frog Isle': '青蛙岛', 'Frozen Guard': '冰霜守卫',
            'Ice Mines': '冰矿', 'Jaguar Falls': '美洲豹瀑布', 'Serpent Beach': '毒蛇海滩',
            'Shattered Desert': '碎石沙漠', 'Splitstone Quarry': '裂石采石场',
            'Stone Keep': '巨石要塞', 'Timber Mill': '伐木场', "Warder's Gate": '守卫之门'
        }
    },
    "zh-tw": {
        season: "第 1 賽季",
        view_bracket: "查看完整賽程",
        sync_live: "即時比賽數據",
        sync_draft_live: "即時比賽與選人",
        sync_challonge_match: "CHALLONGE 比賽已同步",
        sync_challonge_bracket: "CHALLONGE 賽程表已同步",
        sync_challonge_teams: "CHALLONGE 戰隊已載入",
        sync_offline: "離線",
        sync_lost: "連線中斷",
        team_blue: "藍隊",
        team_red: "紅隊",
        bans_label: "禁用",
        next_match: "下一場比賽",
        loading_maps: "正在載入地圖池...",
        loading_tournament: "正在載入比賽...",
        loading_teams: "正在載入隊伍...",
        no_matches: "暫無比賽。",
        no_teams: "暫無報名隊伍。",
        err_bracket: "無法載入賽程表。",
        err_teams: "無法載入隊伍資訊。",
        mvp_title: "⭐ 本局 MVP",
        stat_dmg: "傷害",
        stat_heal: "治療",
        global_comp: "總體數據對比",
        stat_kills: "擊殺",
        stat_total_dmg: "總傷害",
        casters_title: "主播賽評",
        role_caster: "主播",
        role_analyst: "賽評 / 嘉賓",
        tab_match: "比賽與選人",
        tab_maps: "地圖池與禁用",
        tab_stats: "數據與 MVP",
        tab_bracket: "賽程表",
        tab_rosters: "戰隊陣容",
        tab_casters: "主播賽評",
        turn: "當前輪次",
        waiting: "等待中...",
        veto_done: "🏆 選圖完成",
        status_ban: "✕ 禁用",
        status_pick: "✓ 選擇",
        status_decider: "👑 決勝圖",
        round_prefix: "第",
        loser_round_prefix: "敗者組第",
        official_reg: "正式報名",
        maps: {
            'Ascension Peak': '飛升峰', 'Bazaar': '市集', 'Brightmarsh': '明亮沼澤',
            'Fish Market': '魚市', 'Frog Isle': '青蛙島', 'Frozen Guard': '冰霜守衛',
            'Ice Mines': '冰礦', 'Jaguar Falls': '美洲豹瀑布', 'Serpent Beach': '毒蛇海灘',
            'Shattered Desert': '碎石沙漠', 'Splitstone Quarry': '裂石採石場',
            'Stone Keep': '巨石要塞', 'Timber Mill': '伐木場', "Warder's Gate": '守衛之門'
        }
    }
};

let currentLang = localStorage.getItem('anarchy_lang') || 'fr';
let lastVetoState = null;

function t(key) {
    const dict = I18N[currentLang] || I18N.fr;
    return dict[key] || I18N.fr[key] || key;
}

function getMapTranslation(mapEn) {
    const dict = I18N[currentLang] || I18N.fr;
    return (dict.maps && dict.maps[mapEn]) || mapEn;
}

function updateUILanguage() {
    // 1. Mise à jour des textes avec data-i18n
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        if (key) el.textContent = t(key);
    });

    // 2. Mise à jour des infobulles/tooltips des boutons de navigation
    document.querySelectorAll('[data-i18n-tip]').forEach(el => {
        const key = el.getAttribute('data-i18n-tip');
        if (key) el.setAttribute('data-tooltip', t(key));
    });

    // 3. Synchronisation de la valeur du sélecteur HTML
    const switcher = document.getElementById('lang-switcher');
    if (switcher) switcher.value = currentLang;

    // 4. Re-rendu du map veto avec la nouvelle langue
    if (lastVetoState !== null) {
        renderVetoPool(lastVetoState);
    }
}

// Écouteur d'événement sur le sélecteur de langue
document.getElementById('lang-switcher')?.addEventListener('change', (e) => {
    currentLang = e.target.value;
    localStorage.setItem('anarchy_lang', currentLang);
    updateUILanguage();
});

// 🗺️ IMAGES DES MAPS PALADINS
const MAP_IMAGES = {
  'Ascension Peak': 'https://www.mapban.gg/images/maps/paladins/ascension_peak.jpg',
  'Bazaar': 'https://www.mapban.gg/images/maps/paladins/bazaar.jpg',
  'Brightmarsh': 'https://www.mapban.gg/images/maps/paladins/brightmarsh.jpg',
  'Fish Market': 'https://www.mapban.gg/images/maps/paladins/fish_market.jpg',
  'Frog Isle': 'https://www.mapban.gg/images/maps/paladins/frog_isle.jpg',
  'Frozen Guard': 'https://www.mapban.gg/images/maps/paladins/frozen_guard.jpg',
  'Ice Mines': 'https://www.mapban.gg/images/maps/paladins/ice_mines.jpg',
  'Jaguar Falls': 'https://www.mapban.gg/images/maps/paladins/jaguar_falls.jpg',
  'Serpent Beach': 'https://www.mapban.gg/images/maps/paladins/serpent_beach.jpg',
  'Shattered Desert': 'https://www.mapban.gg/images/maps/paladins/shattered_desert.jpg',
  'Splitstone Quarry': 'https://www.mapban.gg/images/maps/paladins/splitstone_quarry.jpg',
  'Stone Keep': 'https://www.mapban.gg/images/maps/paladins/stone_keep.jpg',
  'Timber Mill': 'https://www.mapban.gg/images/maps/paladins/timber_mill.jpg',
  "Warder's Gate": 'https://www.mapban.gg/images/maps/paladins/warders_gate.jpg'
};

const DEFAULT_MAP_NAMES = Object.keys(MAP_IMAGES);

// Éléments du DOM
const anarchyHub = document.getElementById('anarchy-hub');
const dockToggle = document.getElementById('dock-toggle');
const dockBtnMatch = document.getElementById('dock-btn-match');
const dockBtnRoster = document.getElementById('dock-btn-roster');
const syncStatusEl = document.querySelector('.sync-status');

// ==========================================
// UTILITAIRES & SÉCURITÉ
// ==========================================
function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function getChampImg(champName) {
    if (!champName) return '';
    return `${BACKEND_API}/champions/${encodeURIComponent(champName)}.webp`;
}

function getLogoUrl(logoPath) {
    if (!logoPath || typeof logoPath !== 'string' || logoPath.trim() === '') return '';
    const trimmed = logoPath.trim();
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
        return trimmed;
    }
    return `${BACKEND_API}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
}

function updateTeamLogo(imgId, logoSource) {
    const imgEl = document.getElementById(imgId);
    if (!imgEl) return;

    const url = getLogoUrl(logoSource);
    if (url) {
        imgEl.src = url;
        imgEl.classList.remove('hidden');
        imgEl.onerror = () => imgEl.classList.add('hidden');
    } else {
        imgEl.classList.add('hidden');
    }
}

function updateSyncStatus(isLive, label = null) {
    if (!syncStatusEl) return;
    const pulse = syncStatusEl.querySelector('.sync-pulse');
    if (pulse) pulse.style.background = isLive ? 'var(--cyan, #00f3ff)' : 'var(--team-red, #ff0055)';
    
    const textSpan = syncStatusEl.querySelector('[data-i18n="sync_live"]') || syncStatusEl.lastChild;
    if (textSpan) {
        textSpan.textContent = label ? ` ${label}` : ` ${t('sync_live')}`;
    }
}

// ==========================================
// EXTENSION TWITCH HELPER
// ==========================================
// JWT signé par Twitch : c'est lui qui identifie le viewer auprès du serveur pour les votes
let twitchAuthToken = null;

if (window.Twitch && window.Twitch.ext) {
    window.Twitch.ext.onAuthorized((auth) => {
        twitchAuthToken = auth.token || null;
        console.log('Twitch Auth active pour :', auth.channelId);
        refreshAllData();
    });
}

// ==========================================
// NAVIGATION & DOCK
// ==========================================
dockToggle?.addEventListener('click', () => {
    anarchyHub?.classList.toggle('collapsed');
});

dockBtnMatch?.addEventListener('click', () => {
    switchTab('tab-match');
    dockBtnMatch.classList.add('active');
    dockBtnRoster?.classList.remove('active');
    if (anarchyHub?.classList.contains('collapsed')) anarchyHub.classList.remove('collapsed');
});

dockBtnRoster?.addEventListener('click', () => {
    switchTab('tab-rosters');
    dockBtnRoster.classList.add('active');
    dockBtnMatch?.classList.remove('active');
    if (anarchyHub?.classList.contains('collapsed')) anarchyHub.classList.remove('collapsed');
});

document.querySelectorAll('.anarchy-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const targetId = btn.dataset.tab;
        switchTab(targetId);
    });
});

function switchTab(tabId) {
    document.querySelectorAll('.anarchy-tab-btn').forEach(b => {
        b.classList.toggle('active', b.dataset.tab === tabId);
    });
    document.querySelectorAll('.anarchy-view').forEach(p => {
        p.classList.toggle('hidden', p.id !== tabId);
    });

    if (tabId === 'tab-match') {
        dockBtnMatch?.classList.add('active');
        dockBtnRoster?.classList.remove('active');
        fetchDraftData();
    } else if (tabId === 'tab-rosters') {
        dockBtnRoster?.classList.add('active');
        dockBtnMatch?.classList.remove('active');
        fetchRostersData();
    } else if (tabId === 'tab-bracket') {
        dockBtnMatch?.classList.remove('active');
        dockBtnRoster?.classList.remove('active');
        fetchBracketData();
    }
}

// ==========================================
// 1. MATCH EN COURS & DRAFT (/api/draft)
// ==========================================
async function fetchDraftData() {
    try {
        const res = await fetch(`${BACKEND_API}/api/draft`);
        if (!res.ok) throw new Error('API locale draft non joignable');
        const data = await res.json();

        const mapEl = document.getElementById('current-map');
        if (mapEl) {
            mapEl.textContent = data.currentMap || data.map || data.phase || data.round || `${t('round_prefix')} 1`;
        }

        // Équipe Bleue
        if (data.team1) {
            const bTag = document.getElementById('blue-tag');
            const bName = document.getElementById('blue-name');
            const bScore = document.getElementById('blue-score');
            if (bTag) bTag.textContent = data.team1.tag || 'T1';
            if (bName) bName.textContent = data.team1.name || t('team_blue');
            if (bScore) bScore.textContent = data.team1.score ?? 0;

            updateTeamLogo('blue-logo', data.team1.logo || data.team1.logoUrl || data.team1.urlLogo || data.team1.icon);
            renderBans('blue-bans', data.team1.bans || []);
            renderPicks('blue-picks', data.team1.picks || data.team1.players || [], 'blue');
        }

        // Équipe Rouge
        if (data.team2) {
            const rTag = document.getElementById('red-tag');
            const rName = document.getElementById('red-name');
            const rScore = document.getElementById('red-score');
            if (rTag) rTag.textContent = data.team2.tag || 'T2';
            if (rName) rName.textContent = data.team2.name || t('team_red');
            if (rScore) rScore.textContent = data.team2.score ?? 0;

            updateTeamLogo('red-logo', data.team2.logo || data.team2.logoUrl || data.team2.urlLogo || data.team2.icon);
            renderBans('red-bans', data.team2.bans || []);
            renderPicks('red-picks', data.team2.picks || data.team2.players || [], 'red');
        }

        // Match suivant
        const nextCard = document.getElementById('next-match-card');
        if (nextCard && data.nextMatch && (data.nextMatch.team1 || data.nextMatch.team2)) {
            nextCard.classList.remove('hidden');
            const roundInfo = document.getElementById('next-round-info');
            const nextT1 = document.getElementById('next-t1');
            const nextT2 = document.getElementById('next-t2');
            if (roundInfo) roundInfo.textContent = data.nextMatch.roundName || t('next_match');
            if (nextT1) nextT1.textContent = data.nextMatch.team1 || 'TBD';
            if (nextT2) nextT2.textContent = data.nextMatch.team2 || 'TBD';
        } else if (nextCard) {
            nextCard.classList.add('hidden');
        }

        updateSyncStatus(true, t('sync_draft_live'));
    } catch (err) {
        syncDraftFromChallonge();
    }
}

function renderBans(containerId, bans) {
    const container = document.getElementById(containerId);
    if (!container) return;

    const banList = Array.isArray(bans) && bans.length > 0 ? bans : [null, null, null];
    container.innerHTML = banList.map(item => {
        const champ = typeof item === 'object' && item !== null ? (item.champion || item.name || '') : item;
        if (!champ || champ === '-- Ban --' || champ === '-- Non choisi --') {
            return `<div class="mini-ban empty">-</div>`;
        }
        const safeChamp = escapeHtml(champ);
        return `
            <div class="mini-ban" title="${safeChamp}">
                <img src="${getChampImg(champ)}" alt="${safeChamp}" onerror="this.style.opacity='0.2'">
                <span class="ban-x">✕</span>
            </div>
        `;
    }).join('');
}

function renderPicks(containerId, picks, sideColor) {
    const container = document.getElementById(containerId);
    if (!container) return;

    // 1. Garantit toujours un tableau de 5 slots même si la draft est partielle
    const rawPicks = Array.isArray(picks) ? picks : [];
    const pickList = Array.from({ length: 5 }, (_, idx) => rawPicks[idx] || null);

    container.innerHTML = pickList.map((p, idx) => {
        let champ = '';
        let player = `Player ${idx + 1}`;
        let role = '';

        if (typeof p === 'string' && p.trim() !== '') {
            player = p.trim();
        } else if (typeof p === 'object' && p !== null) {
            champ = p.champion || p.champ || p.championName || '';
            const rawPlayer = p.player || p.name || p.pseudo || p.playerName || p.user;
            if (rawPlayer && String(rawPlayer).trim() !== '') {
                player = String(rawPlayer).trim();
            }
            role = p.role || '';
        }

        const cleanChamp = (!champ || champ === '-- Non choisi --') ? '' : champ;
        const hasChamp = Boolean(cleanChamp);

        return `
            <div class="pick-card-cyber ${escapeHtml(sideColor)}">
                ${hasChamp ? `<img class="pick-bg-art" src="${getChampImg(cleanChamp)}" alt="${escapeHtml(cleanChamp)}" onerror="this.style.display='none'">` : ''}
                <div class="pick-data">
                    <span class="p-player">${escapeHtml(player)}</span>
                    <span class="p-champ">
                        ${escapeHtml(cleanChamp) || t('waiting')}
                        ${role ? `<small class="p-role" style="opacity: 0.7; font-size: 9px; margin-left: 4px;">(${escapeHtml(role)})</small>` : ''}
                    </span>
                </div>
            </div>
        `;
    }).join('');
}

// ==========================================
// 2. MAP POOL & MAP VETO STREAM (SSE)
// ==========================================
let vetoSource = null;

function renderVetoPool(state) {
    lastVetoState = state;
    const container = document.getElementById('maps-container');
    if (!container) return;

    const isFinished = state?.isFinished;
    const format = state?.format || 'BO3';
    const activeTeam = state?.activeTeam || t('waiting');
    const team1 = state?.team1 || t('team_blue');
    const team2 = state?.team2 || t('team_red');

    const pool = (state?.pool && state.pool.length > 0)
        ? state.pool
        : DEFAULT_MAP_NAMES.map(name => ({ name, status: 'available' }));

    container.innerHTML = `
        <div class="veto-live-header">
            <div class="veto-teams-bar">
                <span class="veto-team-pill team-1">${escapeHtml(team1)}</span>
                <span class="veto-vs">VS</span>
                <span class="veto-team-pill team-2">${escapeHtml(team2)}</span>
            </div>
            <div class="veto-info-line">
                <span class="format-badge">${escapeHtml(format)}</span>
                <span class="turn-badge ${isFinished ? 'done' : 'ongoing'}">
                    ${isFinished ? t('veto_done') : `👉 ${t('turn')} : <strong>` + escapeHtml(activeTeam) + '</strong>'}
                </span>
            </div>
        </div>

        <div class="maps-veto-grid">
            ${pool.map(m => {
                const mapEn = m.name;
                const mapName = getMapTranslation(mapEn);
                const imgUrl = MAP_IMAGES[mapEn] || m.image || '';
                const status = m.status || 'available';

                let badgeHtml = '';
                if (status === 'banned') badgeHtml = `<div class="veto-status-badge ban">${t('status_ban')}</div>`;
                else if (status === 'picked') badgeHtml = `<div class="veto-status-badge pick">${t('status_pick')}</div>`;
                else if (status === 'decider') badgeHtml = `<div class="veto-status-badge decider">${t('status_decider')}</div>`;

                return `
                    <div class="map-card-item ${escapeHtml(status)}" style="background-image: url('${escapeHtml(imgUrl)}')">
                        ${badgeHtml}
                        ${m.by ? `<div class="veto-by-badge">${escapeHtml(m.by)}</div>` : ''}
                        <div class="map-title-bar">${escapeHtml(mapName)}</div>
                    </div>
                `;
            }).join('')}
        </div>
    `;
}

function initVetoSSE() {
    if (vetoSource) return;

    try {
        vetoSource = new EventSource(`${BACKEND_API}/api/veto-stream`);

        vetoSource.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (data) renderVetoPool(data);
            } catch (err) {
                console.error('Erreur JSON Veto Stream :', err);
            }
        };

        vetoSource.onerror = () => {
            vetoSource?.close();
            vetoSource = null;
            // Affiche la grille par défaut si le serveur est indisponible
            renderVetoPool(null);
            setTimeout(initVetoSSE, 5000);
        };
    } catch {
        renderVetoPool(null);
    }
}

// ==========================================
// 3. BRACKET & ROSTERS
// ==========================================
async function fetchBracketData() {
    const container = document.getElementById('bracket-container');
    if (!container) return;

    try {
        const res = await fetch(`${BACKEND_API}/api/bracket-data`);
        if (res.ok) {
            const data = await res.json();
            if (data.matches && data.matches.length > 0) {
                renderBracketMatches(data.matches, container);
                return;
            }
        }
        throw new Error('Fallback Challonge requis');
    } catch {
        try {
            const tournament = await fetchDirectChallongeData();
            const participants = tournament.participants || [];
            const matches = tournament.matches || [];

            const pMap = {};
            participants.forEach(p => {
                const part = p.participant;
                pMap[part.id] = part.display_name || part.name;
            });

            const parsedMatches = matches.map(m => {
                const match = m.match;
                const scores = (match.scores_csv || '0-0').split('-');
                const s1 = parseInt(scores[0], 10) || 0;
                const s2 = parseInt(scores[1], 10) || 0;

                return {
                    round: match.round,
                    player1Name: pMap[match.player1_id] || 'TBD',
                    player2Name: pMap[match.player2_id] || 'TBD',
                    player1Score: match.state === 'complete' ? s1 : (match.player1_id ? s1 : '-'),
                    player2Score: match.state === 'complete' ? s2 : (match.player2_id ? s2 : '-'),
                    p1Won: Boolean(match.winner_id && match.winner_id === match.player1_id),
                    p2Won: Boolean(match.winner_id && match.winner_id === match.player2_id)
                };
            });

            renderBracketMatches(parsedMatches, container);
            updateSyncStatus(true, t('sync_challonge_bracket'));
        } catch (err) {
            container.innerHTML = `<p class="loading-state">${escapeHtml(t('err_bracket'))}</p>`;
            updateSyncStatus(false, t('sync_lost'));
        }
    }
}

function renderBracketMatches(matches, container) {
    if (!matches || matches.length === 0) {
        container.innerHTML = `<p class="loading-state">${escapeHtml(t('no_matches'))}</p>`;
        return;
    }

    const rounds = {};
    matches.forEach(m => {
        const r = m.round;
        if (!rounds[r]) rounds[r] = [];
        rounds[r].push(m);
    });

    container.innerHTML = Object.keys(rounds).sort((a,b) => Number(a) - Number(b)).map(r => {
        const roundNum = Number(r);
        const roundTitle = roundNum > 0 
            ? `${t('round_prefix')} ${roundNum}` 
            : `${t('loser_round_prefix')} ${Math.abs(roundNum)}`;
        const list = rounds[r];

        return `
            <div class="round-cluster">
                <div class="round-heading">${escapeHtml(roundTitle)}</div>
                ${list.map(m => `
                    <div class="b-match-row">
                        <div class="b-team-line ${m.p1Won ? 'winner' : ''}">
                            <span>${escapeHtml(m.player1Name || 'TBD')}</span>
                            <span class="score">${escapeHtml(m.player1Score ?? '-')}</span>
                        </div>
                        <div class="b-team-line ${m.p2Won ? 'winner' : ''}">
                            <span>${escapeHtml(m.player2Name || 'TBD')}</span>
                            <span class="score">${escapeHtml(m.player2Score ?? '-')}</span>
                        </div>
                    </div>
                `).join('')}
            </div>
        `;
    }).join('');
}

async function fetchRostersData() {
    const container = document.getElementById('rosters-container');
    if (!container) return;

    try {
        const res = await fetch(`${BACKEND_API}/api/challonge/teams`);
        if (res.ok) {
            const teams = await res.json();
            if (Array.isArray(teams) && teams.length > 0) {
                renderBackendRosters(teams, container);
                return;
            }
        }
        throw new Error('Fallback Challonge requis');
    } catch {
        try {
            const tournament = await fetchDirectChallongeData();
            const participants = tournament.participants || [];

            if (participants.length === 0) {
                container.innerHTML = `<p class="loading-state">${escapeHtml(t('no_teams'))}</p>`;
                return;
            }

            container.innerHTML = participants.map(p => {
                const team = p.participant;
                const teamName = team.display_name || team.name || 'Team';
                const tag = teamName.substring(0, 3).toUpperCase();

                return `
                    <div class="roster-panel">
                        <div class="roster-header">
                            <span class="roster-tag-box">${escapeHtml(tag)}</span>
                            <span class="roster-team-name">${escapeHtml(teamName)}</span>
                        </div>
                        <ul class="roster-players-list">
                            <li>
                                <span class="role-pill">SEED #${escapeHtml(team.seed || '-')}</span>
                                <span>${escapeHtml(team.misc || t('official_reg'))}</span>
                            </li>
                        </ul>
                    </div>
                `;
            }).join('');
            updateSyncStatus(true, t('sync_challonge_teams'));
        } catch (err) {
            container.innerHTML = `<p class="loading-state">${escapeHtml(t('err_teams'))}</p>`;
            updateSyncStatus(false, t('sync_lost'));
        }
    }
}

function renderBackendRosters(teams, container) {
    container.innerHTML = teams.map(team => {
        const players = Array.isArray(team.players) ? team.players : [];
        const logoUrl = getLogoUrl(team.logo || team.logoUrl || team.urlLogo);

        return `
            <div class="roster-panel">
                <div class="roster-header">
                    ${logoUrl ? `<img src="${escapeHtml(logoUrl)}" class="team-logo" alt="Logo" onerror="this.style.display='none'">` : ''}
                    <span class="roster-tag-box">${escapeHtml(team.tag || 'TEAM')}</span>
                    <span class="roster-team-name">${escapeHtml(team.name || 'Unknown')}</span>
                </div>
                <ul class="roster-players-list">
                    ${players.map(p => {
                        const pName = typeof p === 'string' ? p : (p.name || p.player || p.pseudo);
                        const pRole = typeof p === 'object' && p.role ? p.role : 'FLEX';
                        return `
                            <li>
                                <span class="role-pill">${escapeHtml(pRole)}</span>
                                <span>${escapeHtml(pName || 'Unknown')}</span>
                            </li>
                        `;
                    }).join('')}
                </ul>
            </div>
        `;
    }).join('');
}

// ==========================================
// 4. FALLBACK CHALLONGE & DRAFT DIRECT
// ==========================================
async function fetchDirectChallongeData() {
    let url = `https://api.challonge.com/v1/tournaments/${TOURNAMENT_SLUG}.json?include_participants=1&include_matches=1`;
    if (CHALLONGE_API_KEY) url += `&api_key=${CHALLONGE_API_KEY}`;

    const proxyUrl = `https://corsproxy.io/?${encodeURIComponent(url)}`;
    const response = await fetch(proxyUrl);
    if (!response.ok) throw new Error(`Challonge API HTTP: ${response.status}`);
    const data = await response.json();
    return data.tournament || data;
}

async function syncDraftFromChallonge() {
    try {
        const tournament = await fetchDirectChallongeData();
        const matches = tournament.matches || [];
        const participants = tournament.participants || [];

        const pMap = {};
        participants.forEach(p => {
            const part = p.participant;
            pMap[part.id] = part.display_name || part.name;
        });

        const activeMatchObj = matches.find(m => m.match.state === 'open') || matches[0];
        if (activeMatchObj) {
            const m = activeMatchObj.match;
            const t1Name = pMap[m.player1_id] || t('team_blue');
            const t2Name = pMap[m.player2_id] || t('team_red');
            const scores = (m.scores_csv || '0-0').split('-');

            const bName = document.getElementById('blue-name');
            const bTag = document.getElementById('blue-tag');
            const bScore = document.getElementById('blue-score');

            if (bName) bName.textContent = t1Name;
            if (bTag) bTag.textContent = t1Name.substring(0, 3).toUpperCase();
            if (bScore) bScore.textContent = scores[0] || '0';

            const rName = document.getElementById('red-name');
            const rTag = document.getElementById('red-tag');
            const rScore = document.getElementById('red-score');

            if (rName) rName.textContent = t2Name;
            if (rTag) rTag.textContent = t2Name.substring(0, 3).toUpperCase();
            if (rScore) rScore.textContent = scores[1] || '0';

            const mapBadge = document.getElementById('current-map');
            if (mapBadge) {
                mapBadge.textContent = m.round > 0 
                    ? `${t('round_prefix')} ${m.round}` 
                    : `${t('loser_round_prefix')} ${Math.abs(m.round)}`;
            }
        }
        updateSyncStatus(true, t('sync_challonge_match'));
    } catch {
        updateSyncStatus(false, t('sync_offline'));
    }
}

// ==========================================================================
// 🎯 MODULE SHOTCALL / PRÉDICTIONS (TWITCH EXTENSION & OVERLAY)
// ==========================================================================

const API_BASE = (typeof BACKEND_API !== 'undefined' && BACKEND_API) ? BACKEND_API.replace(/\/$/, '') : '';

let currentPrediction = null;
let predictionCountdownInterval = null;
let predictionEventSource = null;
let userVotedPredictionId = null;
let userVotedIndex = null;
let reconnectDelay = 2000;

/**
 * Initialise l'écoute des prédictions (Twitch Extension PubSub + Flux SSE de secours)
 */
function initPredictionStream() {
  // 1. Écoute Twitch Extension officielle si le SDK Twitch est présent
  if (window.Twitch && window.Twitch.ext) {
    try {
      window.Twitch.ext.listen('broadcast', (target, contentType, message) => {
        try {
          const parsed = JSON.parse(message);
          handlePredictionEvent(parsed);
        } catch (e) {
          console.error('[SHOTCALL] Erreur parsing PubSub Twitch:', e);
        }
      });
      console.log('[SHOTCALL] Écoute Twitch PubSub initialisée');
    } catch (err) {
      console.warn('[SHOTCALL] Twitch SDK listen non disponible:', err);
    }
  }

  // 2. Flux SSE (Fallback OBS / Standalone / Local)
  if (predictionEventSource) return;

  predictionEventSource = new EventSource(`${API_BASE}/api/prediction-stream`);

  predictionEventSource.onopen = () => {
    reconnectDelay = 2000;
  };

  predictionEventSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      handlePredictionEvent(data);
    } catch (e) {
      console.error('[SHOTCALL] Erreur parsing SSE:', e);
    }
  };

  predictionEventSource.onerror = () => {
    if (predictionEventSource) {
      predictionEventSource.close();
      predictionEventSource = null;
    }
    setTimeout(initPredictionStream, reconnectDelay);
    reconnectDelay = Math.min(reconnectDelay * 1.5, 30000);
  };
}

/**
 * Traite les événements reçus du serveur ou de Twitch
 */
function handlePredictionEvent(payload) {
  if (!payload) return;

  // Normalisation si le backend encapsule dans data / type
  const data = payload.data || payload;

  const popup = document.getElementById('shotcall-live-overlay');
  const statusPill = document.getElementById('shotcall-status-pill');
  const tabQuestion = document.getElementById('shotcall-tab-question');

  // 🛑 CAS 1 : Prédiction terminée / annulée / inactive
  if (!data.active) {
    clearInterval(predictionCountdownInterval);
    currentPrediction = null;

    if (popup) popup.classList.add('hidden');

    if (statusPill) {
      statusPill.textContent = data.winningOption ? 'TERMINÉ' : 'EN ATTENTE';
      statusPill.className = data.winningOption ? 'badge-finished' : 'badge-waiting';
      statusPill.style.background = '';
      statusPill.style.color = '';
    }

    if (tabQuestion) {
      if (data.winningOption) {
        tabQuestion.innerHTML = `🏆 <b>Résultat :</b> ${escapeHtml(data.winningOption)} l'emporte !`;
      } else {
        tabQuestion.textContent = 'Aucune prédiction active pour le moment. Préparez-vous pour la prochaine phase !';
      }
    }

    updateVoteBars(data.votes);
    return;
  }

  // 🟢 CAS 2 : Prédiction en cours
  const isNewQuestion = !currentPrediction || currentPrediction.id !== data.id;
  currentPrediction = data;

  if (isNewQuestion) {
    userVotedPredictionId = null;
    userVotedIndex = null;
    resetVoteButtonStyles();
  }

  // Mise à jour des textes
  const qTitle = data.title || 'Qui va remporter cette phase ?';
  const opt1 = data.options?.[0] || 'Option 1';
  const opt2 = data.options?.[1] || 'Option 2';

  const popTitleEl = document.getElementById('popup-question-title');
  const popOpt1El = document.getElementById('popup-opt1-label');
  const popOpt2El = document.getElementById('popup-opt2-label');

  if (popTitleEl) popTitleEl.textContent = qTitle;
  if (popOpt1El) popOpt1El.textContent = opt1;
  if (popOpt2El) popOpt2El.textContent = opt2;

  if (tabQuestion) tabQuestion.textContent = qTitle;
  const tabOpt1El = document.getElementById('tab-opt1-name');
  const tabOpt2El = document.getElementById('tab-opt2-name');
  if (tabOpt1El) tabOpt1El.textContent = opt1;
  if (tabOpt2El) tabOpt2El.textContent = opt2;

  // Mise à jour de l'état
  if (statusPill) {
    statusPill.textContent = 'VOTE EN COURS';
    statusPill.className = 'badge-active';
    statusPill.style.background = '#9146ff';
    statusPill.style.color = '#fff';
  }

  updateVoteBars(data.votes);

  // Affiche la popup et lance le timer
  if (popup && popup.classList.contains('hidden')) {
    popup.classList.remove('hidden');
  }

  startPredictionTimer(data.duration || 60, data.startedAt);
}

/**
 * Décompte temporel et barre de progression fluide
 */
function startPredictionTimer(durationSec, startedAt) {
  clearInterval(predictionCountdownInterval);

  const timerText = document.getElementById('popup-timer-text');
  const progressBar = document.getElementById('popup-progress-bar');
  const startTime = startedAt || Date.now();
  const totalMs = durationSec * 1000;
  const endTime = startTime + totalMs;

  function tick() {
    const remainingMs = endTime - Date.now();
    const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
    const percent = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));

    if (timerText) timerText.textContent = `${remainingSec}s`;
    if (progressBar) progressBar.style.width = `${percent}%`;

    if (remainingSec <= 0) {
      clearInterval(predictionCountdownInterval);
      if (timerText) timerText.textContent = 'CLOS';
      lockVoteButtons(true);

      setTimeout(() => {
        const popup = document.getElementById('shotcall-live-overlay');
        if (popup) popup.classList.add('hidden');
      }, 3500);
    }
  }

  tick();
  predictionCountdownInterval = setInterval(tick, 200);
}

/**
 * Mise à jour des pourcentages et jauges de vote
 */
function updateVoteBars(votes) {
  const v0 = votes?.[0] || 0;
  const v1 = votes?.[1] || 0;
  const total = v0 + v1;

  const pct0 = total > 0 ? Math.round((v0 / total) * 100) : 50;
  const pct1 = total > 0 ? 100 - pct0 : 50;

  const popPct1 = document.getElementById('popup-opt1-pct');
  const popPct2 = document.getElementById('popup-opt2-pct');
  if (popPct1) popPct1.textContent = `${pct0}%`;
  if (popPct2) popPct2.textContent = `${pct1}%`;

  const tabPct1 = document.getElementById('tab-opt1-pct');
  const tabPct2 = document.getElementById('tab-opt2-pct');
  if (tabPct1) tabPct1.textContent = `${pct0}% (${v0})`;
  if (tabPct2) tabPct2.textContent = `${pct1}% (${v1})`;
}

/**
 * Soumission du vote par le spectateur
 */
async function submitViewerVote(choiceIndex) {
  if (!currentPrediction || !currentPrediction.active) return;
  if (userVotedPredictionId === currentPrediction.id) return; // Un seul vote autorisé

  lockVoteButtons(true);

  // Hors de Twitch (test local avec ALLOW_UNSIGNED_VOTES=true), on garde un ID local de secours
  let viewerId = null;
  if (!twitchAuthToken) {
    try {
      viewerId = localStorage.getItem('anarchy_viewer_id');
      if (!viewerId) {
        viewerId = 'v_' + Math.random().toString(36).substring(2, 11);
        localStorage.setItem('anarchy_viewer_id', viewerId);
      }
    } catch (e) {
      viewerId = 'v_' + Math.random().toString(36).substring(2, 11);
    }
  }

  try {
    const headers = { 'Content-Type': 'application/json' };
    if (twitchAuthToken) headers['Authorization'] = `Bearer ${twitchAuthToken}`;

    const res = await fetch(`${API_BASE}/api/prediction/vote`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        predictionId: currentPrediction.id,
        choiceIndex: choiceIndex,
        viewerId: viewerId
      })
    });

    if (res.ok) {
      userVotedPredictionId = currentPrediction.id;
      userVotedIndex = choiceIndex;
      applyVotedButtonStyles(choiceIndex);
    }
  } catch (err) {
    console.error('[SHOTCALL] Erreur lors de l’envoi du vote:', err);
  } finally {
    lockVoteButtons(false);
  }
}

/**
 * Helpers UI pour verrouiller/styliser les boutons de vote
 */
function lockVoteButtons(locked) {
  const buttons = document.querySelectorAll('.shotcall-vote-btn');
  buttons.forEach(btn => {
    btn.style.pointerEvents = locked ? 'none' : 'auto';
  });
}

function resetVoteButtonStyles() {
  const buttons = document.querySelectorAll('.shotcall-vote-btn');
  buttons.forEach(btn => {
    btn.classList.remove('selected-choice');
    btn.style.border = '';
    btn.style.boxShadow = '';
    btn.style.opacity = '1';
  });
}

function applyVotedButtonStyles(selectedIndex) {
  const buttons = document.querySelectorAll('.shotcall-vote-btn');
  buttons.forEach((btn, idx) => {
    if (idx === selectedIndex) {
      btn.classList.add('selected-choice');
      btn.style.border = '2px solid #ffffff';
      btn.style.boxShadow = '0 0 12px rgba(255, 255, 255, 0.7)';
      btn.style.opacity = '1';
    } else {
      btn.style.opacity = '0.5';
    }
  });
}

// Clics sur les boutons Pop-up & Onglet
document.addEventListener('DOMContentLoaded', () => {
  const popBtn0 = document.getElementById('popup-btn-opt1');
  const popBtn1 = document.getElementById('popup-btn-opt2');
  if (popBtn0) popBtn0.addEventListener('click', () => submitViewerVote(0));
  if (popBtn1) popBtn1.addEventListener('click', () => submitViewerVote(1));

  const tabBtn0 = document.getElementById('tab-btn-opt1');
  const tabBtn1 = document.getElementById('tab-btn-opt2');
  if (tabBtn0) tabBtn0.addEventListener('click', () => submitViewerVote(0));
  if (tabBtn1) tabBtn1.addEventListener('click', () => submitViewerVote(1));

  const dockBtnShotcall = document.getElementById('dock-btn-shotcall');
  if (dockBtnShotcall) {
    dockBtnShotcall.addEventListener('click', () => {
      if (typeof switchTab === 'function') switchTab('tab-shotcall');
      if (typeof updateActiveDockBtn === 'function') updateActiveDockBtn(dockBtnShotcall);
    });
  }
});

// ==========================================
// BOUCLES & INITIALISATION
// ==========================================
function refreshAllData() {
  if (typeof updateUILanguage === 'function') updateUILanguage();
  if (typeof fetchDraftData === 'function') fetchDraftData();
  if (typeof fetchRostersData === 'function') fetchRostersData();
  if (typeof fetchBracketData === 'function') fetchBracketData();
  if (typeof initVetoSSE === 'function') initVetoSSE();
  initPredictionStream();
}

if (typeof fetchDraftData === 'function') setInterval(fetchDraftData, 2000);
setInterval(() => {
  if (typeof fetchRostersData === 'function') fetchRostersData();
  if (typeof fetchBracketData === 'function') fetchBracketData();
}, 30000);

refreshAllData();