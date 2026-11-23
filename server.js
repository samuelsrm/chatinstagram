const express = require('express');
const app = express();
const http = require('http').createServer(app);
const io = require('socket.io')(http);
const path = require('path');

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Contas autorizadas
const usuariosAutorizados = [
  { email: 'ana@empresa.com', senha: '123', nome: 'Ana Silva' },
  { email: 'carlos@empresa.com', senha: '123', nome: 'Carlos Souza' },
  { email: 'admin@empresa.com', senha: 'admin', nome: 'Admin' }
];

// Histórico apenas do Chat Geral
const historicoGeral = [];

// Usuários online: { socketId: { nome, email, socketId } }
const usuariosOnline = {};

// Rota de Login e Cadastro
app.post('/api/auth', (req, res) => {
  const { acao, email, senha, nome } = req.body;

  if (!email || !senha) {
    return res.status(400).json({ erro: 'Preencha e-mail e senha.' });
  }

  if (acao === 'cadastro') {
    if (!nome || nome.trim().length < 2) {
      return res.status(400).json({ erro: 'Informe seu nome completo.' });
    }
    const existe = usuariosAutorizados.find(u => u.email === email.toLowerCase());
    if (existe) {
      return res.status(400).json({ erro: 'Este e-mail já está cadastrado.' });
    }
    const novoUsuario = { email: email.toLowerCase(), senha, nome: nome.trim() };
    usuariosAutorizados.push(novoUsuario);
    return res.json({ sucesso: true, usuario: { nome: novoUsuario.nome, email: novoUsuario.email } });
  }

  const usuario = usuariosAutorizados.find(
    u => u.email === email.toLowerCase() && u.senha === senha
  );

  if (!usuario) {
    return res.status(401).json({ erro: 'E-mail ou senha inválidos.' });
  }

  return res.json({ sucesso: true, usuario: { nome: usuario.nome, email: usuario.email } });
});

function atualizarListaOnline() {
  io.emit('online users', Object.values(usuariosOnline));
}

io.on('connection', (socket) => {
  // Registra o usuário e coloca ele automaticamente no Chat Geral
  socket.on('register user', ({ nome, email }) => {
    socket.nomeUsuario = nome;
    socket.join('geral');

    usuariosOnline[socket.id] = {
      socketId: socket.id,
      nome,
      email
    };

    atualizarListaOnline();
    socket.emit('load history', historicoGeral);
    socket.to('geral').emit('system message', `${nome} entrou no chat.`);
  });

  // Solicitar histórico do Chat Geral ao voltar de uma DM
  socket.on('get general history', () => {
    socket.emit('load history', historicoGeral);
  });

  // Mensagem para todos (Chat Geral)
  socket.on('chat message', (data) => {
    const mensagemCompleta = {
      id: socket.id,
      nome: data.nome,
      mensagem: data.mensagem,
      hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    };

    historicoGeral.push(mensagemCompleta);
    if (historicoGeral.length > 50) historicoGeral.shift();

    io.to('geral').emit('chat message', mensagemCompleta);
  });

  // Mensagem Privada (Direct)
  socket.on('private message', ({ paraSocketId, mensagem }) => {
    const remetente = usuariosOnline[socket.id];
    if (!remetente) return;

    const dadosMensagem = {
      deSocketId: socket.id,
      deNome: remetente.nome,
      paraSocketId,
      mensagem,
      hora: new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
    };

    io.to(paraSocketId).emit('private message', dadosMensagem);
    socket.emit('private message', dadosMensagem);
  });

  socket.on('disconnect', () => {
    if (socket.nomeUsuario) {
      socket.to('geral').emit('system message', `${socket.nomeUsuario} saiu do chat.`);
    }
    delete usuariosOnline[socket.id];
    atualizarListaOnline();
  });
});

const PORT = process.env.PORT || 3000;
http.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor Direct rodando na porta ${PORT}`);
});