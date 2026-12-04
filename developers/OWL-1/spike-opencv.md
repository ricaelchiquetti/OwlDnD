# Spike (descartável): OpenCV.js para paredes e portas
Spec leve (spike exploratório; se vingar, entra com spec e testes). Pergunta: o `@techstark/opencv-js` (carregado só quando usado) roda no Owlbear/GitHub Pages, quanto custa (tamanho, 1º carregamento) e acerta mais que o código próprio? Ferramenta **Spike: OpenCV** (`src/spikeCv.js`):
- **Load OpenCV**: carrega e mede tempo e bytes.
- **Walls (click)**: cinza → desfoque Gaussiano 3×3 (sigma 1) → seleção dos tons parecidos com o clicado (± tolerância) → `findContours` + `approxPolyDP`; prévia laranja; mostra tempo e contagens.
- **Doors**: arrastar um retângulo (amostra) → **Search doors (cv)**: `matchTemplate` (TM_SQDIFF_NORMED com máscara) em 24 ângulos × espelho; prévia verde; mostra acertos, escore e tempo.
Nada compartilhado é criado.

## Resultado parcial (2026-12-04)
**Portas: aprovado** pelo mestre (funcionou e a busca ficou muito mais rápida) → adotado em `spec-paredes-por-cor.md`, adendo 6. **Paredes: ainda não avaliado**; o spike `spikeCv.js` fica até a decisão.

## Encerrado (2026-12-04)
Portas e paredes foram adotadas (`spec-paredes-por-cor.md`, adendos 6 e 7). `spikeCv.js` removido.
