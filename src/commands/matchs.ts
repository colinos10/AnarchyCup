import { 
  SlashCommandBuilder, 
  ChatInputCommandInteraction, 
  AutocompleteInteraction, 
  EmbedBuilder, 
  GuildMember 
} from 'discord.js';
import { challongeAPI, TOURNAMENT_SLUG } from '../services/challonge.js';
import { playerService } from '../services/player.service.js';
import { PaladinsCatService } from '../services/paladinscat.service.js';
import { matchOverlayService } from '../services/match.service.js';

export const data = new SlashCommandBuilder()
  .setName('matchs')
  .setDescription('Affiche votre prochain match, la liste globale ou la fiche d\'un match Paladins')
  .addStringOption(opt =>
    opt
      .setName('match_paladins')
      .setDescription('ID ou lien du match Paladins (ex: 1282355674 ou https://paladinscat.com/matches/...)')
      .setRequired(false)
  )
  .addStringOption(opt =>
    opt
      .setName('equipe')
      .setDescription('Sélectionnez une équipe participante Challonge')
      .setRequired(false)
      .setAutocomplete(true)
  )
  .addStringOption(opt =>
    opt
      .setName('equipe1')
      .setDescription('Nom personnalisé pour l\'Équipe 1 (Bleu) sur l\'overlay')
      .setRequired(false)
  )
  .addStringOption(opt =>
    opt
      .setName('equipe2')
      .setDescription('Nom personnalisé pour l\'Équipe 2 (Rouge) sur l\'overlay')
      .setRequired(false)
  )
  .addBooleanOption(opt =>
    opt
      .setName('tous')
      .setDescription('Afficher la liste globale de tous les matchs Challonge')
      .setRequired(false)
  );

// 🔍 1. GESTION DE L'AUTOCOMPLÉTION (Liste uniquement les équipes Challonge)
export async function autocomplete(interaction: AutocompleteInteraction) {
  const focusedValue = interaction.options.getFocused().toLowerCase();

  try {
    const res = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}.json`, {
      params: { include_participants: 1 }
    });

    const participants: any[] = res.data.tournament.participants || [];

    const teamNames = participants
      .map(p => p.participant.name || p.participant.display_name)
      .filter((name): name is string => Boolean(name));

    const filtered = teamNames
      .filter(name => name.toLowerCase().includes(focusedValue))
      .slice(0, 25);

    await interaction.respond(
      filtered.map(name => ({ name, value: name }))
    );
  } catch (error) {
    console.error('Erreur autocomplete matchs:', error);
    await interaction.respond([]);
  }
}

// ⚔️ 2. EXÉCUTION DE LA COMMANDE
export async function execute(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply();

  const paladinsInput = interaction.options.getString('match_paladins')?.trim();
  const customTeam1 = interaction.options.getString('equipe1')?.trim();
  const customTeam2 = interaction.options.getString('equipe2')?.trim();

  // ==========================================
  // --- CAS 0 : APERÇU MATCH PALADINS --------
  // ==========================================
  if (paladinsInput) {
    const cleanMatchId = PaladinsCatService.extractMatchId(paladinsInput);

    if (!cleanMatchId) {
      await interaction.editReply(
        `❌ Impossible d'extraire un ID de match valide depuis votre saisie : \`${paladinsInput}\`.\n` +
        `👉 Veuillez fournir un ID à 8-12 chiffres ou un lien direct (ex: \`1282355674\` ou \`https://paladinscat.com/matches/1282355674\`).`
      );
      return;
    }

    const currentMatch = matchOverlayService.getMatch();

    // 📡 Synchronisation de l'overlay OBS avec l'ID du match Paladins
    matchOverlayService.setMatch({
      matchId: cleanMatchId,
      team1: { 
        name: customTeam1 || currentMatch?.team1.name || 'Équipe 1',
        score: currentMatch?.team1.score ?? 0
      },
      team2: { 
        name: customTeam2 || currentMatch?.team2.name || 'Équipe 2',
        score: currentMatch?.team2.score ?? 0
      },
      catUrl: `https://paladinscat.com/matches/${cleanMatchId}`,
      guruUrl: `https://paladins.guru/match/${cleanMatchId}`,
      updatedAt: new Date().toISOString()
    });

    // Génération directe de l'Embed et des boutons de redirection
    const { embed, row } = PaladinsCatService.buildMatchEmbed(cleanMatchId);
    await interaction.editReply({ embeds: [embed], components: [row] });
    return;
  }

  // ==========================================
  // --- LOGIQUE EXISTANTE CHALLONGE ----------
  // ==========================================
  try {
    const res = await challongeAPI.get(`/tournaments/${TOURNAMENT_SLUG}.json`, {
      params: { include_participants: 1, include_matches: 1 }
    });

    const tournament = res.data.tournament;
    const participantsList: any[] = tournament.participants || [];
    const matchesList: any[] = tournament.matches || [];

    // Map ID -> Nom
    const partsMap = new Map<number, string>(
      participantsList.map((p: any) => [
        p.participant.id, 
        p.participant.name || p.participant.display_name
      ])
    );

    const showAll = interaction.options.getBoolean('tous') ?? false;

    // --- CAS 1 : TOUS LES MATCHS ---
    if (showAll) {
      const embed = new EmbedBuilder()
        .setTitle('🏆 Liste des Matchs')
        .setColor(0x00AE86);

      let desc = '';
      matchesList.slice(0, 10).forEach((m: any) => {
        const match = m.match;
        const p1 = partsMap.get(match.player1_id) || 'À déterminer';
        const p2 = partsMap.get(match.player2_id) || 'À déterminer';
        desc += `**Match [ID: \`${match.id}\`]** : ${p1} vs ${p2} — Statut: \`${match.state}\`\n`;
      });

      embed.setDescription(desc || 'Aucun match trouvé.');
      await interaction.editReply({ embeds: [embed] });
      return;
    }

    // --- CAS 2 : RECHERCHE DE L'ÉQUIPE ---
    let query = interaction.options.getString('equipe')?.trim();
    const member = interaction.member as GuildMember;
    const profile = playerService.getPlayer(interaction.user.id);

    const matchesName = (challongeName: string, search: string) => {
      const c = challongeName.toLowerCase().trim();
      const s = search.toLowerCase().trim();
      return c === s || c.includes(s) || s.includes(c);
    };

    let matchedParticipant: any = null;

    // A. Si l'équipe a été choisie via l'option (ou tapée)
    if (query) {
      matchedParticipant = participantsList.find((p: any) => {
        const name = p.participant.name || p.participant.display_name || '';
        return matchesName(name, query!);
      });
    }

    // B. Détection automatique via les rôles Discord
    if (!matchedParticipant && member?.roles?.cache) {
      for (const role of member.roles.cache.values()) {
        if (role.name === '@everyone') continue;

        const cleanRoleName = role.name.replace(/^[^\w\s]+|[^\w\s]+$/g, '').trim();

        matchedParticipant = participantsList.find((p: any) => {
          const pName = (p.participant.name || p.participant.display_name || '').toLowerCase().trim();
          const rName = role.name.toLowerCase().trim();
          const cName = cleanRoleName.toLowerCase();

          return pName === rName || pName === cName || pName.includes(cName) || cName.includes(pName);
        });

        if (matchedParticipant) break;
      }
    }

    // C. Détection via IGN ou pseudo Discord
    if (!matchedParticipant) {
      const candidates = [
        profile?.ign,
        member?.displayName,
        interaction.user.globalName,
        interaction.user.username
      ].filter(Boolean) as string[];

      for (const cand of candidates) {
        matchedParticipant = participantsList.find((p: any) => {
          const pName = p.participant.name || p.participant.display_name || '';
          return matchesName(pName, cand);
        });
        if (matchedParticipant) break;
      }
    }

    // Si aucune équipe trouvée
    if (!matchedParticipant) {
      await interaction.editReply(
        `❌ Impossible de relier votre compte à une équipe Challonge.\n` +
        `👉 Veuillez choisir une équipe dans la liste : \`/matchs equipe:<Choisir dans la liste>\``
      );
      return;
    }

    const participantId = matchedParticipant.participant.id;
    const participantRealName = matchedParticipant.participant.name || matchedParticipant.participant.display_name;

    // Récupérer les matchs non finis de cette équipe
    const pendingMatches = matchesList
      .map((m: any) => m.match)
      .filter((m: any) => 
        (m.player1_id === participantId || m.player2_id === participantId) &&
        m.state !== 'complete'
      )
      .sort((a: any, b: any) => (a.suggested_play_order || a.id) - (b.suggested_play_order || b.id));

    if (pendingMatches.length === 0) {
      await interaction.editReply(`ℹ️ Aucun match à venir pour **${participantRealName}** (équipe éliminée ou tournoi terminé).`);
      return;
    }

    const nextMatch = pendingMatches[0];
    const isP1 = nextMatch.player1_id === participantId;
    const opponentId = isP1 ? nextMatch.player2_id : nextMatch.player1_id;
    const opponentName = opponentId ? (partsMap.get(opponentId) || 'Adversaire inconnu') : '⏳ En attente du vainqueur précédent';

    const isOpen = nextMatch.state === 'open';

    // 🔒 Génération d'un nom de partie et d'un code de salon fixes et stables pour ce match
    const lobbyName = `Tournoi R${nextMatch.round} - Match ${nextMatch.identifier || nextMatch.id}`;
    const lobbyPassword = `match${Math.abs(Number(nextMatch.id)) % 10000}`;

    // 📡 Synchronisation de l'overlay OBS en direct avec ce match Challonge
    matchOverlayService.setMatch({
      matchId: String(nextMatch.identifier || nextMatch.id),
      round: nextMatch.round,
      team1: { name: customTeam1 || participantRealName, score: 0 },
      team2: { name: customTeam2 || opponentName, score: 0 },
      lobbyName,
      lobbyPassword,
      updatedAt: new Date().toISOString()
    });

    const embed = new EmbedBuilder()
      .setTitle(`⚔️ Prochain Match — ${participantRealName}`)
      .setColor(isOpen ? 0x00FF88 : 0xFEE75C)
      .addFields(
        { name: 'Adversaire', value: `**${opponentName}**`, inline: true },
        { name: 'Round', value: `Round ${nextMatch.round}`, inline: true },
        { name: 'Statut', value: isOpen ? '🟢 Prêt à être joué' : '🟡 En attente du tour précédent', inline: true },
        { 
          name: '🎮 Informations Partie Personnalisée (Custom Game)', 
          value: `• **Nom de partie :** \`${lobbyName}\`\n• **Mot de passe :** \`${lobbyPassword}\`\n• **ID Match Challonge :** \`${nextMatch.identifier || nextMatch.id}\``, 
          inline: false 
        }
      )
      .setFooter({ text: 'Tournoi Challonge • Overlay OBS synchronisé' })
      .setTimestamp();

    await interaction.editReply({ embeds: [embed] });

  } catch (error) {
    console.error('Erreur commande matchs:', error);
    await interaction.editReply('❌ Erreur lors de la récupération des données Challonge.');
  }
}