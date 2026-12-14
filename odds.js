const DEFAULT_PACK_TYPES = ['Aluminium', 'Carbon Fiber', 'Ceramic', 'Ceramic Lite', 'Plastic', 'Platinum', 'Racing Pack', 'Steel', 'Titanium', 'Sapphire', 'Diamond', 'Black Diamond'];

const DEFAULT_OBTAINED_OPTIONS = ['Adverts', 'Air Miles', 'Builder Coins', 'Cash', 'Challenge', 'Daily', 'Event', 'Free', 'Gold', 'IRL Money', 'Nismo', 'Objectives', 'Oddities Coin', 'Racing Coin', 'Spotted', 'Tri-series'];

const DEFAULT_FLAVOUR_OPTIONS = [];

function canonicalPackType(val) {
            const trimmed = (val || '').trim();
            if (!trimmed) return '';
            if (trimmed.toLowerCase() === 'carbon fibre' || trimmed.toLowerCase() === 'carbon fiber') {
                return 'Carbon Fiber';
            }
            return trimmed;
        }

const PACK_ODDS_DATA = {
            "Plastic": {
                "Regular": {
                    "1": { "Uncommon": 15.0, "Common": 85.0 },
                    "2": { "Uncommon": 15.0, "Common": 85.0 },
                    "3": { "Uncommon": 15.0, "Common": 85.0 },
                    "4": { "Uncommon": 15.0, "Common": 85.0 },
                    "5": { "Rare": 1.5, "Uncommon": 68.5, "Common": 30.0 }
                },
                "Not regular": {
                    "1": { "Common": 100.0 },
                    "2": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "3": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "4": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "5": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 }
                }
            },
            "Steel": {
                "Regular": {
                    "1": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "2": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "3": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "4": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "5": { "Super Rare": 1.0, "Rare": 37.5, "Uncommon": 61.5 }
                },
                "Not regular": {
                    "1": { "Uncommon": 100.0 },
                    "2": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "3": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "4": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 },
                    "5": { "Rare": 1.25, "Uncommon": 32.0, "Common": 66.75 }
                }
            },
            "Aluminium": {
                "Regular": {
                    "1": { "Rare": 2.0, "Uncommon": 98.0 },
                    "2": { "Rare": 2.0, "Uncommon": 98.0 },
                    "3": { "Rare": 2.0, "Uncommon": 98.0 },
                    "4": { "Super Rare": 3.5, "Rare": 20.0, "Uncommon": 76.5 },
                    "5": { "Ultra Rare": 1.5, "Super Rare": 18.5, "Rare": 80.0 }
                },
                "Not regular": {
                    "1": { "Rare": 1.5, "Uncommon": 98.5 },
                    "2": { "Rare": 1.5, "Uncommon": 98.5 },
                    "3": { "Rare": 1.5, "Uncommon": 98.5 },
                    "4": { "Super Rare": 3.0, "Rare": 17.5, "Uncommon": 79.5 },
                    "5": { "Ultra Rare": 1.25, "Super Rare": 17.5, "Rare": 81.25 }
                }
            },
            "Ceramic": {
                "Regular": {
                    "1": { "Rare": 5.0, "Uncommon": 95.0 },
                    "2": { "Rare": 5.0, "Uncommon": 95.0 },
                    "3": { "Super Rare": 2.5, "Rare": 18.5, "Uncommon": 79.0 },
                    "4": { "Legendary": 0.1, "Epic": 0.25, "Ultra Rare": 0.5, "Super Rare": 34.15, "Rare": 65.0 },
                    "5": { "Legendary": 0.65, "Epic": 2.5, "Ultra Rare": 14.0, "Super Rare": 82.85 }
                },
                "Not regular": {
                    "1": { "Rare": 5.0, "Uncommon": 95.0 },
                    "2": { "Rare": 5.0, "Uncommon": 95.0 },
                    "3": { "Super Rare": 1.75, "Rare": 16.0, "Uncommon": 82.25 },
                    "4": { "Legendary": 0.06, "Epic": 0.09, "Ultra Rare": 0.33, "Super Rare": 24.0, "Rare": 75.52 },
                    "5": { "Legendary": 0.45, "Epic": 2.0, "Ultra Rare": 11.0, "Super Rare": 86.55 }
                }
            },
            "Ceramic Lite": {
                "Not regular": {
                    "1": { "Rare": 5.0, "Uncommon": 95.0 },
                    "2": { "Rare": 5.0, "Uncommon": 95.0 },
                    "3": { "Rare": 20.0, "Uncommon": 80.0 },
                    "4": { "Rare": 100.0 },
                    "5": { "Legendary": 0.5, "Epic": 2.0, "Ultra Rare": 7.5, "Super Rare": 90.0 }
                }
            },
            "Carbon Fiber": {
                "Regular": {
                    "1": { "Super Rare": 2.5, "Rare": 97.5 },
                    "2": { "Super Rare": 5.0, "Rare": 95.0 },
                    "3": { "Super Rare": 10.0, "Rare": 90.0 },
                    "4": { "Legendary": 0.5, "Epic": 2.75, "Ultra Rare": 7.5, "Super Rare": 89.25 },
                    "5": { "Legendary": 2.5, "Epic": 17.75, "Ultra Rare": 79.75 }
                },
                "Not regular": {
                    "1": { "Super Rare": 2.5, "Rare": 97.5 },
                    "2": { "Super Rare": 5.0, "Rare": 95.0 },
                    "3": { "Super Rare": 10.0, "Rare": 90.0 },
                    "4": { "Legendary": 0.5, "Epic": 2.75, "Ultra Rare": 7.5, "Super Rare": 89.25 },
                    "5": { "Legendary": 2.5, "Epic": 17.75, "Ultra Rare": 79.75 }
                }
            },
            "Super Carbon": {
                "Regular": {
                    "1": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "2": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "3": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "4": { "Ultra Rare": 10.0, "Super Rare": 90.0 },
                    "5": { "Legendary": 3.0, "Epic": 20.0, "Ultra Rare": 77.0 }
                },
                "Not regular": {
                    "1": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "2": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "3": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "4": { "Ultra Rare": 10.0, "Super Rare": 90.0 },
                    "5": { "Legendary": 3.0, "Epic": 20.0, "Ultra Rare": 77.0 }
                }
            },
            "Platinum": {
                "Regular": {
                    "1": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "2": { "Ultra Rare": 10.0, "Super Rare": 90.0 },
                    "3": { "Ultra Rare": 10.0, "Super Rare": 90.0 },
                    "4": { "Ultra Rare": 100.0 },
                    "5": { "Legendary": 5.0, "Epic": 35.0, "Ultra Rare": 60.0 }
                },
                "Not regular": {
                    "1": { "Ultra Rare": 5.0, "Rare": 95.0 },
                    "2": { "Ultra Rare": 10.0, "Super Rare": 90.0 },
                    "3": { "Ultra Rare": 10.0, "Super Rare": 90.0 },
                    "4": { "Ultra Rare": 100.0 },
                    "5": { "Legendary": 5.0, "Epic": 35.0, "Ultra Rare": 60.0 }
                }
            },
            "Titanium": {
                "Regular": {
                    "1": { "Epic": 5.0, "Super Rare": 95.0 },
                    "2": { "Epic": 5.0, "Super Rare": 95.0 },
                    "3": { "Epic": 10.0, "Super Rare": 90.0 },
                    "4": { "Epic": 10.0, "Ultra Rare": 90.0 },
                    "5": { "Legendary": 20.0, "Epic": 80.0 }
                },
                "Not regular": {
                    "1": { "Epic": 5.0, "Super Rare": 95.0 },
                    "2": { "Epic": 5.0, "Super Rare": 95.0 },
                    "3": { "Epic": 10.0, "Super Rare": 90.0 },
                    "4": { "Epic": 10.0, "Ultra Rare": 90.0 },
                    "5": { "Legendary": 20.0, "Epic": 80.0 }
                }
            },
            "Sapphire": {
                "Regular": {
                    "1": { "Epic": 5.0, "Ultra Rare": 95.0 },
                    "2": { "Epic": 10.0, "Ultra Rare": 90.0 },
                    "3": { "Epic": 10.0, "Ultra Rare": 90.0 },
                    "4": { "Epic": 100.0 },
                    "5": { "Legendary": 35.0, "Epic": 65.0 }
                },
                "Not regular": {
                    "1": { "Epic": 5.0, "Ultra Rare": 95.0 },
                    "2": { "Epic": 10.0, "Ultra Rare": 90.0 },
                    "3": { "Epic": 10.0, "Ultra Rare": 90.0 },
                    "4": { "Epic": 100.0 },
                    "5": { "Legendary": 35.0, "Epic": 65.0 }
                }
            },
            "Diamond": {
                "Regular": {
                    "1": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "2": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "3": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "4": { "Legendary": 10.0, "Epic": 90.0 },
                    "5": { "Legendary": 100.0 }
                },
                "Not regular": {
                    "1": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "2": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "3": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "4": { "Legendary": 10.0, "Epic": 90.0 },
                    "5": { "Legendary": 100.0 }
                }
            },
            "Black Diamond": {
                "Regular": {
                    "1": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "2": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "3": { "Legendary": 10.0, "Epic": 90.0 },
                    "4": { "Legendary": 50.0, "Epic": 50.0 },
                    "5": { "Legendary": 100.0 }
                },
                "Not regular": {
                    "1": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "2": { "Legendary": 5.0, "Ultra Rare": 95.0 },
                    "3": { "Legendary": 10.0, "Epic": 90.0 },
                    "4": { "Legendary": 50.0, "Epic": 50.0 },
                    "5": { "Legendary": 100.0 }
                }
            },
            "Racing Pack": {
                "Regular": {
                    "1": { "Legendary": 0.5, "Epic": 1.5, "Ultra Rare": 8.0, "Super Rare": 30.0, "Rare": 60.0 }
                }
            }
        };
