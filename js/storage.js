/**
 * Curated Character Roster, Special Powers Registry, and Local Stats Storage.
 * Designed to scale cleanly to many characters without runtime add/delete UI.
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
   * Master Roster — add new characters here as cartoon heads are added to ./photos/
   */
  const ROSTER = [
    {
      id: 'dad',
      name: 'Dad',
      photoDataUrl: 'photos/Dad.png',
      croppedDataUrl: 'photos/Dad.png',
      style: 'bobblehead',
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
      color: '#ff9f1a',
      powerId: 'loaf_bark',
      isCutoutHead: true,
    },
    {
      id: 'vini_jr',
      name: 'Vini Jr.',
      photoDataUrl: 'photos/ViniJr.png',
      croppedDataUrl: 'photos/ViniJr.png',
      style: 'bobblehead',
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
      color: '#ec4899',
      powerId: 'taylor_highnote',
      isCutoutHead: true,
    },
  ];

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
  }

  CC.storage = {
    SPECIAL_POWERS,
    ROSTER,
    getRoster,
    saveCharBestScore,
    getGlobalStats,
    saveGlobalStats,
  };
})(window.CrossyCrew = window.CrossyCrew || {});
