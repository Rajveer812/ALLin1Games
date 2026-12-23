const WORD_LEVELS = {
  easy: [
    'apple', 'banana', 'sun', 'moon', 'star', 'tree', 'house', 'car', 'bus', 'bike',
    'cat', 'dog', 'fish', 'bird', 'duck', 'frog', 'cow', 'pig', 'lion', 'bear',
    'cake', 'pizza', 'ice cream', 'cookie', 'bread', 'egg', 'milk', 'cup', 'spoon', 'fork',
    'hat', 'shoe', 'sock', 'shirt', 'glasses', 'watch', 'ring', 'key', 'lock', 'book',
    'pen', 'pencil', 'chair', 'table', 'bed', 'door', 'window', 'clock', 'lamp', 'phone',
    'ball', 'kite', 'drum', 'bell', 'flag', 'boat', 'ship', 'train', 'plane', 'rocket',
    'cloud', 'rain', 'snow', 'fire', 'flower', 'leaf', 'grass', 'apple pie', 'donut', 'burger',
    'heart', 'smile', 'crown', 'sword', 'shield', 'ladder', 'bridge', 'tent', 'candle', 'balloon',
  ],
  medium: [
    'elephant', 'penguin', 'giraffe', 'octopus', 'butterfly', 'dolphin', 'kangaroo', 'chameleon',
    'flamingo', 'hedgehog', 'crocodile', 'peacock', 'squirrel', 'cheetah', 'platypus', 'turtle',
    'hamburger', 'sushi', 'pancake', 'watermelon', 'pineapple', 'croissant', 'spaghetti', 'taco',
    'popcorn', 'cupcake', 'avocado', 'sandwich', 'milkshake', 'umbrella', 'telescope', 'guitar',
    'bicycle', 'lighthouse', 'compass', 'backpack', 'headphones', 'keyboard', 'camera', 'submarine',
    'microphone', 'hourglass', 'parachute', 'skateboard', 'sunglasses', 'trophy', 'lantern', 'magnet',
    'robot', 'laptop', 'spaceship', 'helicopter', 'volcano', 'waterfall', 'rainbow', 'cactus',
    'pyramid', 'windmill', 'island', 'castle', 'igloo', 'campfire', 'tornado', 'mountain',
    'glacier', 'treehouse', 'desert', 'scarecrow', 'binoculars', 'trampoline', 'microscope', 'boomerang',
    'astronaut', 'pirate', 'wizard', 'superhero', 'ninja', 'detective', 'vampire', 'mermaid',
  ],
  hard: [
    'electricity', 'gravity', 'deja vu', 'camouflage', 'constellation', 'illusion', 'silhouette', 'echo',
    'hibernation', 'photosynthesis', 'time travel', 'brainstorm', 'quicksand', 'mirage', 'labyrinth', 'archaeologist',
    'ventriloquist', 'black hole', 'sleepwalking', 'photobomb', 'cliffhanger', 'procrastination', 'telepathy', 'nightmare',
    'whisper', 'earthquake', 'reflection', 'avalanche', 'blueprint', 'pendulum', 'championship', 'secret agent',
    'orchestra', 'kaleidoscope', 'origami', 'hypnosis', 'marionette', 'nostalgia', 'adrenaline', 'boomerang',
    'chameleon', 'eclipse', 'fossil', 'geyser', 'horizon', 'insomnia', 'jackpot', 'karate',
    'lightning', 'maze', 'navigation', 'oasis', 'paradox', 'quarantine', 'riddle', 'sabotage',
    'treasure map', 'universe', 'vortex', 'waterfall', 'x-ray', 'yoga', 'zeppelin', 'alchemy',
    'blizzard', 'centaur', 'dominoes', 'espresso', 'fireworks', 'gargoyle', 'hologram', 'invention',
    'jigsaw', 'lullaby', 'metronome', 'neon sign', 'obstacle', 'periscope', 'ricochet', 'shadow',
  ],
};

// Ensure zero cross-tier duplicates
const seen = new Set();
for (const level of ['easy', 'medium', 'hard']) {
  WORD_LEVELS[level] = WORD_LEVELS[level].filter((w) => {
    const clean = w.trim().toLowerCase();
    if (seen.has(clean)) return false;
    seen.add(clean);
    return true;
  });
}

const WORD_BANK = [...WORD_LEVELS.easy, ...WORD_LEVELS.medium, ...WORD_LEVELS.hard];

module.exports = { WORD_LEVELS, WORD_BANK };
