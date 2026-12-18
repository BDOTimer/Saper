(function (global) {
  "use strict";

  const GJ = global.GJ;
  if (!GJ) return;

  const windowNames = [
    "FO",
    "ED",
    "KEY_EXIT",
    "UniverseJS",
    "ProfileStore",
    "Settings",
    "HeroesList",
    "MusFon1",
    "GLB",
    "Galaxy",
    "Pers",
    "CargoA",
    "Ship",
    "ShipB",
    "ShipC",
    "ShipD",
    "ShipsMan",
    "Game",
    "ModelTradeA",
    "PlanetsManager",
    "StarG",
    "Star",
    "Station",
    "EPIC",
    "COSMOS",
    "TRADE",
    "EnemyA",
    "ExplosionEffect",
    "RadarHolo",
    "SNDS",
    "SNDFON",
    "PANEL_L",
    "MNote",
    "TuneMenu",
    "UIInputName",
    "openUiProfileChoice",
    "UiProfileChoice",
    "AudioManager",
    "showVersionToast",
    "playClick",
    "playClickSetVolume"
  ];

  for (const name of windowNames) {
    if (typeof global[name] !== "undefined") GJ.register(name, global[name]);
  }

  const lexicalNames = {
    StarA: () => (typeof StarA !== "undefined" ? StarA : undefined),
    PLANET: () => (typeof PLANET !== "undefined" ? PLANET : undefined),
    HYPERFX: () => (typeof HYPERFX !== "undefined" ? HYPERFX : undefined),
    SKYSTAR: () => (typeof SKYSTAR !== "undefined" ? SKYSTAR : undefined),
    HELP: () => (typeof HELP !== "undefined" ? HELP : undefined)
  };

  for (const [name, resolve] of Object.entries(lexicalNames)) {
    const value = resolve();
    if (typeof value !== "undefined") GJ.register(name, value);
  }
})(window);
