/**
 * Curated Hero Roster, Special Powers Registry, and High Scores Storage
 * (Cloudflare KV `/api/scores` with automatic localStorage fallback).
 */

(function (CC) {
  const SPECIAL_POWERS = {
    dad_blaster: {
      id: 'dad_blaster',
      kind: 'obliterate',
      weapon: 'gun',
      name: 'Car Blaster',
      icon: '🔫',
      buttonLabel: 'BLAST!',
      shortLabel: '🔫 Blaster',
      theme: 'fire',
      description: 'Fires his blaster to obliterate cars on the 1st row ahead (5s cooldown). Power-ups expand range to 2nd row + obstacles or cut cooldown!',
      baseCooldown: 5.0,
      minCooldown: 1.5,
      cooldownStep: 1.0,
      maxUpgradeLevel: 3,
    },
    loaf_bark: {
      id: 'loaf_bark',
      kind: 'freeze',
      weapon: 'none',
      name: 'Time-Freeze Bark',
      icon: '🐾',
      buttonLabel: 'BARK!',
      shortLabel: '❄️ Freeze Bark',
      theme: 'ice',
      description: 'Lets out a mighty bark that freezes traffic, trains & logs for 2s (5s cooldown) while Loafy hops freely!',
      baseCooldown: 5.0,
      minCooldown: 1.5,
      cooldownStep: 1.0,
      baseFreezeDuration: 2.0,
      freezeDurationStep: 0.6,
      maxUpgradeLevel: 3,
    },
    vini_ball: {
      id: 'vini_ball',
      kind: 'obliterate',
      weapon: 'ball',
      name: 'Super Ball Strike',
      icon: '⚽',
      buttonLabel: 'SHOOT!',
      shortLabel: '⚽ Ball Strike',
      theme: 'fire',
      description: 'Rockets his soccer ball to obliterate cars on the 1st row ahead (5s cooldown). Power-ups expand range to 2nd row + obstacles or cut cooldown!',
      baseCooldown: 5.0,
      minCooldown: 1.5,
      cooldownStep: 1.0,
      maxUpgradeLevel: 3,
    },
    taylor_highnote: {
      id: 'taylor_highnote',
      kind: 'freeze',
      weapon: 'mic',
      name: 'High Note Freeze',
      icon: '🎤',
      buttonLabel: 'SING!',
      shortLabel: '❄️ High Note',
      theme: 'ice',
      description: 'Belts a dazzling high note into her microphone, freezing traffic, trains & logs for 2s (5s cooldown) while she hops freely!',
      baseCooldown: 5.0,
      minCooldown: 1.5,
      cooldownStep: 1.0,
      baseFreezeDuration: 2.0,
      freezeDurationStep: 0.6,
      maxUpgradeLevel: 3,
    },
  };

  /**
   * Master Hero Roster — add new heroes here as voxel heads are added to ./photos/
   */
  const ROSTER = [
    {
      id: 'dad',
      name: 'Dad',
      photoDataUrl: 'photos/Dad.png',
      croppedDataUrl: 'photos/Dad.png',
      style: 'bobblehead',
      bodyType: 'human',
      color: '#2f89ff',
      powerId: 'dad_blaster',
      isCutoutHead: true,
    },
    {
      id: 'loafy',
      name: 'Loafy',
      photoDataUrl: 'photos/Loafy.png',
      croppedDataUrl: 'photos/Loafy.png',
      style: 'bobblehead',
      bodyType: 'dog',
      color: '#e5b363',
      collarColor: '#ef4444',
      powerId: 'loaf_bark',
      isCutoutHead: true,
    },
    {
      id: 'vini_jr',
      name: 'Vini Jr.',
      photoDataUrl: 'photos/ViniJr.png',
      croppedDataUrl: 'photos/ViniJr.png',
      style: 'bobblehead',
      bodyType: 'human',
      color: '#f5b800',
      powerId: 'vini_ball',
      isCutoutHead: true,
    },
    {
      id: 'taylor_swift',
      name: 'Taylor Swift',
      photoDataUrl: 'photos/TaylorSwift.png',
      croppedDataUrl: 'photos/TaylorSwift.png',
      style: 'bobblehead',
      bodyType: 'human',
      color: '#ec4899',
      powerId: 'taylor_highnote',
      isCutoutHead: true,
    },
  ];

  const SCORES_KEY = 'crossy_heroes_scores_v1';
  const USERNAME_KEY = 'crossy_heroes_username';

  function loadCharBestScores() {
    try {
      const raw = localStorage.getItem('crossy_crew_char_bests');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveCharBestScore(charId, score) {
    const map = loadCharBestScores();
    if (score > (map[charId] || 0)) {
      map[charId] = score;
      try {
        localStorage.setItem('crossy_crew_char_bests', JSON.stringify(map));
      } catch {
        // Ignore storage errors
      }
    }
  }

  function getRoster() {
    const bestMap = loadCharBestScores();
    return ROSTER.map((entry) => ({
      ...entry,
      bestScore: Number(bestMap[entry.id] || 0),
    }));
  }

  function getGlobalStats() {
    return {
      bestScore: Number(localStorage.getItem('crossy_crew_best') || 0),
      coins: Number(localStorage.getItem('crossy_crew_coins') || 0),
      selectedId: localStorage.getItem('crossy_crew_selected') || ROSTER[0].id,
      cameosEnabled: localStorage.getItem('crossy_crew_cameos') !== '0',
      username: localStorage.getItem(USERNAME_KEY) || '',
    };
  }

  function saveGlobalStats(partial) {
    if (partial.bestScore !== undefined) {
      localStorage.setItem('crossy_crew_best', String(partial.bestScore));
    }
    if (partial.coins !== undefined) {
      localStorage.setItem('crossy_crew_coins', String(partial.coins));
    }
    if (partial.selectedId !== undefined) {
      localStorage.setItem('crossy_crew_selected', String(partial.selectedId));
    }
    if (partial.cameosEnabled !== undefined) {
      localStorage.setItem('crossy_crew_cameos', partial.cameosEnabled ? '1' : '0');
    }
    if (partial.username !== undefined) {
      localStorage.setItem(USERNAME_KEY, String(partial.username));
    }
  }

  function normalizeScores(list) {
    if (!Array.isArray(list)) return [];
    const cleaned = list
      .filter((x) => x && typeof x.username === 'string' && x.username.trim().length > 0 && Number.isFinite(Number(x.score)))
      .map((x) => ({
        id: String(x.id || `${x.username}_${x.score}_${x.ts || 0}`),
        username: x.username.trim().slice(0, 18),
        score: Math.max(0, Math.floor(Number(x.score))),
        charId: String(x.charId || 'dad'),
        charName: String(x.charName || 'Hero'),
        ts: Number(x.ts || Date.now()),
      }));
    // Deduplicate by id
    const byId = new Map();
    for (const item of cleaned) byId.set(item.id, item);
    const out = Array.from(byId.values());
    out.sort((a, b) => (b.score - a.score) || (b.ts - a.ts));
    return out.slice(0, 200);
  }

  function loadLocalScores() {
    try {
      const raw = localStorage.getItem(SCORES_KEY);
      return normalizeScores(raw ? JSON.parse(raw) : []);
    } catch {
      return [];
    }
  }

  function saveLocalScores(scores) {
    try {
      localStorage.setItem(SCORES_KEY, JSON.stringify(normalizeScores(scores)));
    } catch {
      // Ignore quota errors
    }
  }

  async function fetchLeaderboard() {
    const local = loadLocalScores();
    if (!window.location.protocol.startsWith('http')) {
      return local;
    }
    try {
      const resp = await fetch('/api/scores', { cache: 'no-store' });
      if (!resp.ok) return local;
      const data = await resp.json();
      const remote = Array.isArray(data) ? data : (data.scores || []);
      const merged = normalizeScores([...remote, ...local]);
      saveLocalScores(merged);
      return merged;
    } catch {
      return local;
    }
  }

  async function submitScore(entry) {
    const record = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      username: String(entry.username || '').trim().slice(0, 18),
      score: Math.max(0, Math.floor(Number(entry.score || 0))),
      charId: String(entry.charId || 'dad'),
      charName: String(entry.charName || 'Hero'),
      ts: Date.now(),
    };
    const updatedLocal = normalizeScores([record, ...loadLocalScores()]);
    saveLocalScores(updatedLocal);

    if (!window.location.protocol.startsWith('http')) {
      return { record, scores: updatedLocal };
    }

    try {
      const resp = await fetch('/api/scores', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(record),
      });
      if (resp.ok) {
        const data = await resp.json();
        const remote = Array.isArray(data) ? data : (data.scores || []);
        const merged = normalizeScores([...remote, ...updatedLocal]);
        saveLocalScores(merged);
        return { record, scores: merged };
      }
    } catch {
      // Offline fallback already saved locally
    }
    return { record, scores: updatedLocal };
  }

  CC.storage = {
    SPECIAL_POWERS,
    ROSTER,
    getRoster,
    saveCharBestScore,
    getGlobalStats,
    saveGlobalStats,
    loadLocalScores,
    fetchLeaderboard,
    submitScore,
  };
})(window.CrossyCrew = window.CrossyCrew || {});
