globalThis.RS = globalThis.RS || {};

(function (RS) {
  "use strict";

  const CATEGORIES = [
    { id: "maester", label: "Research" },
    { id: "pit",     label: "Dragon Research" }
  ];

  const GATE_LABELS = {
    maester:   "Maester Tower",
    dragonPit: "Dragon Pit",
    dragon:    "Dragon level"
  };

  const PROPERTY_LABELS = {
    TroopdefenseVsPlayer: "Troop Defense vs Player",
    MarchSlots: "March Slots",
    ArmyFormationSlots: "Army Formation Slots",
    GearPresets: "Gear Presets",
    PresetManager_HeroCouncilCount: "Hero Council Presets",
    PresetManager_DragonCount: "Dragon Preset Slots",
    HealTime: "Wounded Heal Time",
    MarchingSpeedVsResource: "March Speed vs Resource",
    MarchSpeedVsPlayerSeatofPower: "March Speed vs Seat of Power",
    DragonTrinket: "Dragon Trinket Slot",
    DragonHealthRegenRate: "Dragon Health Regen",
    MarchingSpeedJoinRally: "March Speed Joining Rally"
  };

  const PROPERTY_UNITS = {
    MaxMarchSize: "", MaxMarchSizeVsSOP: "", DragonMaxMarchSize: "",
    DragonMarchSizeVsPlayer: "",
    PresetManager_DragonCount: "", DragonTrinket: ""
  };

  const ITEM_LABELS = {
    dragonI: "Dragon Lore",
    dragonII: "Dragon Secrets",
    dragonIII: "Dragon Tomes"
  };

  RS.trees = {
    CATEGORIES, GATE_LABELS, PROPERTY_LABELS, PROPERTY_UNITS, ITEM_LABELS
  };
})(globalThis.RS);
