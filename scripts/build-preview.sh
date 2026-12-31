#!/bin/sh
set -eu
# Publish only explicitly selected static files. Never copy the checkout wholesale.
mkdir -p public/assets/fonts
cp studio.css studio-language.js index.html styles.css cim-editorial.css script.js integrations.js _headers public/
cp assets/taller-entre-olivos.jpg public/assets/
cp assets/favicon.png assets/apple-touch-icon.png public/
cp "LOGO PNG.png" "public/LOGO PNG.png"
cp assets/fonts/*.woff2 assets/fonts/OFL-Montserrat.txt public/assets/fonts/
for asset in cim-studio-logo-ink.png collection.webp collection-detail.webp collection-space.webp cover-pool.webp cover-volcan.webp cover-soporte.webp cover-tramuntana.webp cover-tramuntana-final.webp cover-pool-s135-b120-srgb.webp cover-volcan-s135-b120-srgb.webp cover-soporte-s135-b120-srgb.webp cover-tramuntana-s135-b120-srgb.webp cover-jaboneras-s135-b120-srgb.webp; do
  if [ -f "assets/$asset" ]; then
    cp "assets/$asset" "public/assets/$asset"
  fi
done

mkdir -p public/bienvenida
cp welcome/index.html welcome/welcome.css welcome/welcome.js public/bienvenida/
mkdir -p public/careers/preferences
cp careers/preferences/index.html careers/preferences/preferences.css careers/preferences/preferences.js public/careers/preferences/
mkdir -p public/controlled/newsletter
cp controlled/newsletter/index.html controlled/newsletter/test.css controlled/newsletter/test.js public/controlled/newsletter/
mkdir -p public/controlled/registrations
cp controlled/registrations/index.html controlled/registrations/test.css controlled/registrations/test.js public/controlled/registrations/
mkdir -p public/recomienda public/cajita public/baja
cp baja/index.html baja/confirm.js public/baja/
cp recomienda/index.html recomienda/recomienda.css recomienda/recomienda.js public/recomienda/
cp recomienda/editorial.css recomienda/editorial.js recomienda/set-tallat-caja.webp public/recomienda/
mkdir -p public/recomienda/confirmacion
cp recomienda/confirmacion/index.html public/recomienda/confirmacion/
cp recomienda/confirmation.js public/recomienda/
cp cajita/language.js public/cajita/
cp cajita/index.html cajita/checkout.js cajita/cajita.css cajita/set-tallat-01.webp cajita/set-tallat-02.webp cajita/set-tallat-03.webp cajita/lana-mallorca.webp cajita/serra-tramuntana.webp public/cajita/
mkdir -p public/cajita/confirmacion
cp cajita/confirmacion/index.html cajita/confirmacion/status.js public/cajita/confirmacion/
mkdir -p public/taller
cp taller/index.html taller/taller.css taller/taller.js public/taller/
cp cajita/sandbox-taza-en-mano.webp public/taller/forma.webp
cp cajita/set-tallat-03.webp public/taller/esmalte.webp
cp cajita/set-tallat-02.webp public/taller/pieza.webp
node scripts/prepare-legal.mjs
node scripts/prepare-launch.mjs
node scripts/build-subscription-welcome.mjs
cp _redirects public/
node scripts/prepare-editorial.mjs
node scripts/version-referral-assets.mjs
