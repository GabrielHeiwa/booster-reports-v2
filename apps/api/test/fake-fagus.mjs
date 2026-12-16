// Fala o mesmo protocolo do Fagus. O texto do documento escolhe o que ele vai fazer.
const frame = (type, header, blobs = []) => {
  const json = Buffer.from(JSON.stringify({ ...header, blobs: blobs.map((blob) => blob.length) }));
  const start = Buffer.alloc(9);
  start.writeUInt32LE(5 + json.length + blobs.reduce((sum, blob) => sum + blob.length, 0), 0);
  start.write(type, 4, 'latin1');
  start.writeUInt32LE(json.length, 5);
  return Buffer.concat([start, json, ...blobs]);
};

process.stdout.write(frame('H', { sandbox: 'on' }));
let input = Buffer.alloc(0);
process.stdin.on('data', (chunk) => {
  input = Buffer.concat([input, chunk]);
  if (input.length < 4 || input.length < 4 + input.readUInt32LE(0)) return;
  const jsonEnd = 9 + input.readUInt32LE(5);
  const header = JSON.parse(input.toString('utf8', 9, jsonEnd));
  const html = input.toString('utf8', jsonEnd, jsonEnd + header.blobs[0]);
  input = input.subarray(4 + input.readUInt32LE(0));

  if (html === 'caia') process.exit(3);
  if (html === 'trave') return;
  if (html === 'lixo') return process.stdout.write(Buffer.from([1, 0, 0, 0, 0, 0]));
  if (html === 'recuse') {
    return process.stdout.write(frame('E', { message: 'não deu', diagnostics: [{ code: 'limit.memory' }] }));
  }
  const pdf = Buffer.from(`%PDF ${process.pid} ${Object.keys(process.env).includes('SEGREDO')}`);
  const answer = frame('P', { pages: 2, rss: 1 }, [pdf]);
  // Em dois pedaços, cortados no meio do cabeçalho.
  process.stdout.write(answer.subarray(0, 3));
  setTimeout(() => process.stdout.write(answer.subarray(3)), 10);
});
process.stdin.on('end', () => process.exit(0));
