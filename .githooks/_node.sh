# Le Node du dépôt. Un vieux Node resté en tête du PATH (nvm en laisse souvent un) ne sait pas lire ces
# scripts : on prend alors celui que demande .nvmrc.
if [ -f .nvmrc ] && [ -d "$HOME/.nvm/versions/node" ]; then
  wanted=$(tr -d 'v \n' < .nvmrc | cut -d. -f1)
  found=$(ls -d "$HOME/.nvm/versions/node/v$wanted".* 2>/dev/null | sort -V | tail -1)
  # Un « if » : sans lui, « set -e » arrêterait là, sans un mot, un hook qui ne trouve pas ce Node.
  if [ -n "$found" ]; then PATH="$found/bin:$PATH"; fi
fi
