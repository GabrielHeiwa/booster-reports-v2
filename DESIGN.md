# Booster Reports

Ferramenta de trabalho: a pessoa monta um relatório olhando para a folha. A interface fica quieta em volta, e a folha aparece como vai sair no papel. Lembra o bloco de notas fiscais: azul de carbono, amarelo da segunda via e papel branco.

## Temas

O site segue o tema do computador (`prefers-color-scheme`) e muda na hora, sem botão. Todas as cores são variáveis no começo de `apps/web/src/style.css`; o bloco do tema escuro fica no fim do mesmo arquivo. Cor nova entra nos dois.

| Papel | Variável | Claro | Escuro |
|---|---|---|---|
| Fundo da página | `--panel2` | `#f2f5f6` | `#12181f` |
| Barra, painéis e cartões | `--card` | `#ffffff` | `#161d25` |
| Campos e botões | `--field` | `#ffffff` | `#1b242d` |
| Mesa em volta da folha | `--desk` | `#d5dcdf` | `#0c1116` |
| Texto | `--ink` | `#18222e` | `#e6ebf0` |
| Texto de apoio | `--mut` | `#51606d` | `#a3b0bb` |
| Linhas | `--line` | `#c8d1d6` | `#2f3a45` |
| Azul em texto, foco e seleção | `--carbon` | `#1f3f8c` | `#8fadf2` |
| Azul de fundo, com texto branco | `--fill` | `#1f3f8c` | `#3a5fc0` |
| Dado que vem da planilha | `--via`, `--via-soft` | `#ffe27a`, `#fff4c9` | `#e9c65a`, `#3b3316` |
| Certo | `--ok` | `#1b6a44` | `#6cc79b` |
| Errado | `--bad` | `#a3301d` | `#f0907d` |
| Folha na tela | `--sheet` | `#ffffff` | `#1a222b` |

- **O amarelo tem um sentido só:** valor que veio da planilha ou dos dados do relatório. Na fila, ele marca o que está sendo gerado.
- **O PDF é sempre claro.** O desenho impresso vem de `packages/core` e não conhece tema. A visualização do PDF mostra o arquivo de verdade, branco nos dois temas.
- **A cor do relatório é da pessoa.** No escuro, a folha clareia essa cor só onde ela vira título, linha ou barra. O valor salvo não muda.
- **Código de barras, QR, logo e imagem** ficam sempre sobre branco, porque o leitor precisa do contraste.

`tests/theme.spec.ts` mede o contraste de todo texto visível nos dois temas: 4,5 no texto comum e 3 no grande.

## Letra e formas

Barlow, 400 e 700, servida pelo próprio site. Corpo de 15 px, títulos de 17 e 28 px, números sempre da mesma largura. Cantos de 6 px. Sombra só na folha, no botão escolhido e no que flutua. Ícones de traço, em `apps/web/src/icons.tsx`.

No celular, as três colunas do editor viram abas: Dados, Folha e Ajustes.
