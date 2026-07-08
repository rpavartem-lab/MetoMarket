const fs = require('fs');

console.log('Reading real_data.js...');
const code = fs.readFileSync('./real_data.js', 'utf8');
const modifiedCode = code.replace(/^const /, 'var ');
eval(modifiedCode);

// Filter out the old mock items
const validFragmentItems = REAL_LOTS.filter(l => l.source !== 'tgmarket');
console.log(`Filtered out mock items. Real Fragment items left: ${validFragmentItems.length}`);

console.log('Reading tgmarket_dump.json...');
const mtprotoItems = JSON.parse(fs.readFileSync('./tgmarket_dump.json', 'utf8'));
console.log(`Loaded ${mtprotoItems.length} real TG Market MTProto items.`);

const combined = [...validFragmentItems, ...mtprotoItems];

// Shuffle
combined.sort(() => Math.random() - 0.5);
console.log(`Total combined items: ${combined.length}`);

fs.writeFileSync('./real_data.js', 'const REAL_LOTS = ' + JSON.stringify(combined, null, 2) + ';\n');
console.log('Done! Updated real_data.js with pure real data.');
