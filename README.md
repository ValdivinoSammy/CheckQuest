# CheckQuest

Organizador de tarefas criado com React, TypeScript e Vite, com listas, mural de prioridades e temas claro e escuro.

## Executar no Windows

```powershell
npm.cmd ci
npm.cmd run dev
```

Use o endereço que o Vite mostrar no terminal. O modo visitante funciona com o armazenamento local do navegador.

## Organização

- Crie uma nota do tipo **Tarefas** ou **Lista**. As notas de tarefas aceitam descrição e links. As listas têm um campo de entrada rápida para adicionar itens e mantêm os itens marcados visíveis.
- Tarefas concluídas saem da nota aberta e do mural e ficam disponíveis em **Concluídas**, agrupadas por nota. Reabra uma tarefa para voltar a vê-la na nota aberta.
- Use o alfinete para fixar uma tarefa no mural ou retirá-la. No mural, arraste a tarefa pelo alfinete no topo ou use as setas quando ele estiver em foco. Redimensione pelo canto inferior direito ou pelos botões de mais e menos, que mudam o tamanho em cinco pontos percentuais. As setas no canto ajustam um ponto por vez. A posição e o tamanho ficam salvos.
- Use o controle deslizante acima da parede para alterar o zoom ou o botão de ajuste para enquadrar o mural inteiro. Em telas pequenas, as notas começam empilhadas e podem crescer até a largura da parede. As posições do mural de celular são salvas separadamente das do computador.
- Busque por título, descrição ou nome da nota. Alterne entre tema claro e escuro com o botão de sol ou lua no menu.

## Contas e Firebase

Enquanto você usa o organizador sem conta, as alterações ficam no armazenamento local do navegador. Ao entrar, os dados locais salvos são mesclados com os da conta. A cópia de visitante é limpa somente após a gravação em nuvem, e alterações feitas enquanto você está na conta são gravadas no Firestore.

Para conectar o CheckQuest a um projeto Firebase:

1. Registre um app Web no projeto e habilite **E-mail/senha** no Authentication. Crie o banco Cloud Firestore.
2. Copie `.env.example` para `.env.local` e preencha os campos com a configuração pública do app Web. Reinicie o Vite. O Git ignora o arquivo `.env.local`.
3. Publique as regras do banco com `firebase deploy --only firestore:rules --project ID_DO_PROJETO`.

O cadastro e o login usam e-mail e senha no Firebase Authentication. O nome de usuário aparece no perfil, e o Firestore restringe cada espaço de trabalho ao UID da conta. Na estrutura inicial, cada espaço usa um documento e está sujeito ao limite de 1 MiB por documento do Firestore.

Depois de entrar, clique no nome ou avatar na barra para editar o nome de usuário e a foto.

## Publicação

O GitHub Pages publica a interface pela ação em `.github/workflows/pages.yml`. O workflow usa a base informada pelo Pages e lê da configuração do repositório as quatro variáveis `VITE_FIREBASE_*` descritas em `.env.example`. A autenticação e o armazenamento continuam no Firebase.

## Verificação

```powershell
npm.cmd run lint
npm.cmd run build
```
