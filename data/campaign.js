// Fallback data, used only when no Google Sheet is connected (see data/config.js).
// Once the sheet is live, edit everything on the site or in the sheet instead.
window.CAMPAIGN = {
  "settings": {
    "name": "Spoils of the Fall",
    "startDistricts": [
      "middle-bridge"
    ],
    "discordChannelUrl": ""
  },
  "warbands": [
    {
      "id": "red-vigil",
      "name": "The Order of the Red Vigil",
      "faction": "Undead",
      "player": "Pawel",
      "color": "#c0392b",
      "rating": 134,
      "roster": "",
      "token_foothold": "tokens/flail-foothold.jpg",
      "token_explored": "tokens/flail-explored.jpg",
      "token_image": ""
    },
    {
      "id": "spectaculum",
      "name": "Spectaculum Incendium",
      "faction": "Witch Hunters",
      "player": "Joey",
      "color": "#e08a2e",
      "rating": 160,
      "roster": "",
      "token_foothold": "tokens/pistol-foothold.jpg",
      "token_explored": "tokens/pistol-explored.jpg",
      "token_image": ""
    },
    {
      "id": "tante-karla",
      "name": "Tante Karla and the Rejects",
      "faction": "Undead",
      "player": "Otto",
      "color": "#6fbf8a",
      "rating": 114,
      "roster": "",
      "token_foothold": "tokens/skull-foothold.jpg",
      "token_explored": "tokens/skull-explored.jpg",
      "token_image": ""
    },
    {
      "id": "stormravens",
      "name": "Stormravens",
      "faction": "Mercenaries (Middenheim)",
      "player": "Marek",
      "color": "#4f7fd6",
      "rating": "",
      "roster": "",
      "token_foothold": "tokens/compass-foothold.jpg",
      "token_explored": "tokens/compass-explored.jpg",
      "token_image": ""
    },
    {
      "id": "shadow-claws",
      "name": "Shadow Claws",
      "faction": "Cult of the Possessed",
      "player": "Leon",
      "color": "#9b6bd6",
      "rating": "",
      "roster": "",
      "token_foothold": "",
      "token_explored": "",
      "token_image": "tokens/possessed.jpg"
    },
    {
      "id": "ashen-oath",
      "name": "The Ashen Oath",
      "faction": "Dwarf Treasure Hunters",
      "player": "Sven",
      "color": "#b9a27a",
      "rating": 111,
      "roster": "",
      "token_foothold": "tokens/bell-foothold.jpg",
      "token_explored": "tokens/bell-explored.jpg",
      "token_image": ""
    },
    {
      "id": "beastie-boys",
      "name": "Beastie Boys",
      "faction": "Beastmen Raiders",
      "player": "Richard",
      "color": "#8c6b3f",
      "rating": "",
      "roster": "",
      "token_foothold": "tokens/apple-foothold.jpg",
      "token_explored": "tokens/apple-explored.jpg",
      "token_image": ""
    }
  ],
  "games": [
    {
      "id": "g001",
      "date": "2026-11-05",
      "warbands": [
        "red-vigil",
        "ashen-oath"
      ],
      "winner": "red-vigil",
      "scenario": "Skirmish",
      "district": "middle-bridge",
      "result": "The Ashen Oath routed voluntarily",
      "story": "",
      "photos": [],
      "discord": ""
    },
    {
      "id": "g002",
      "date": "2026-11-08",
      "warbands": [
        "red-vigil",
        "beastie-boys"
      ],
      "winner": "red-vigil",
      "scenario": "Occupy",
      "district": "middle-bridge",
      "result": "Beastie Boys routed voluntarily",
      "story": "",
      "photos": [],
      "discord": ""
    },
    {
      "id": "g003",
      "date": "2026-11-10",
      "warbands": [
        "beastie-boys",
        "tante-karla",
        "shadow-claws"
      ],
      "winner": "shadow-claws",
      "scenario": "Spawn Hunting",
      "district": "merchants-quarter",
      "result": "Shadow Claws last standing",
      "story": "",
      "photos": [],
      "discord": ""
    },
    {
      "id": "g004",
      "date": "2026-11-11",
      "warbands": [
        "ashen-oath",
        "spectaculum"
      ],
      "winner": "spectaculum",
      "scenario": "Traces to Empire",
      "district": "middle-bridge",
      "result": "The Ashen Oath routed by dice",
      "story": "",
      "photos": [],
      "discord": ""
    },
    {
      "id": "g005",
      "date": "2026-11-18",
      "warbands": [
        "spectaculum",
        "shadow-claws"
      ],
      "winner": "spectaculum",
      "scenario": "Skirmish",
      "district": "amphitheatre",
      "result": "Shadow Claws routed",
      "story": "",
      "photos": [],
      "discord": ""
    },
    {
      "id": "g006",
      "date": "2026-11-25",
      "warbands": [
        "spectaculum",
        "stormravens"
      ],
      "winner": "stormravens",
      "scenario": "Skirmish",
      "district": "merchants-quarter",
      "result": "Spectaculum Incendium failed the rout",
      "story": "",
      "photos": [],
      "discord": ""
    },
    {
      "id": "g007",
      "date": "2026-11-30",
      "warbands": [
        "ashen-oath",
        "tante-karla"
      ],
      "winner": "tante-karla",
      "scenario": "Wyrdstone Hunt",
      "district": "count-steinhardts-palace",
      "result": "The Ashen Oath routed voluntarily",
      "story": "",
      "photos": [],
      "discord": ""
    },
    {
      "id": "g008",
      "date": "2026-12-01",
      "warbands": [
        "stormravens",
        "red-vigil"
      ],
      "winner": "red-vigil",
      "scenario": "Occupy",
      "district": "executioners-square",
      "result": "Stormravens routed voluntarily",
      "story": "",
      "photos": [],
      "discord": ""
    }
  ]
};
