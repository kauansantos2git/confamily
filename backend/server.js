const env = require('./src/config/env');
const app = require('./src/app');
const { encerrarVencidos } = require('./src/services/eventos');

// Encerramento automático de eventos, independente de alguém abrir o sistema.
const encerrar = () => encerrarVencidos().catch((e) => console.error('Encerramento de eventos:', e.message));
encerrar();
setInterval(encerrar, 60000);

// Algumas hospedagens (ex.: alwaysdata) informam o endereço de escuta na variável IP.
const where = process.env.IP ? [env.port, process.env.IP] : [env.port];
app.listen(...where, () => console.log(`Confamily no ar na porta ${env.port}`));
