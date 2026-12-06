import { CART_MAX_ITEMS, type BeatLicenseOffer } from '@beats/shared';
import { Button, ButtonLink } from '../../components/Button';
import { useToast } from '../../components/Toast';
import { cart, useCart } from './cart';

/** Acción de cada tarjeta de licencia: añadir, cambiar la licencia elegida o ir al carrito. */
export function AddToCart({ beatId, offer, beatTitle }: { beatId: string; offer: BeatLicenseOffer; beatTitle: string }) {
  const { licenseFor } = useCart();
  const toast = useToast();
  const chosen = licenseFor(beatId);

  if (chosen === offer.licenseId) {
    return (
      <ButtonLink to="/carrito" variant="secondary" icon="check" block>
        En el carrito · Ver carrito
      </ButtonLink>
    );
  }
  if (!offer.purchasable) {
    return (
      <Button variant="secondary" block disabled>
        No disponible ahora
      </Button>
    );
  }
  const add = () => {
    if (!cart.set(beatId, offer.licenseId)) {
      toast(`El carrito admite como máximo ${CART_MAX_ITEMS} beats.`, 'error');
      return;
    }
    toast(chosen ? `Licencia cambiada a ${offer.name}` : `«${beatTitle}» añadido al carrito`);
  };
  return (
    <Button variant={offer.isExclusive ? 'primary' : 'secondary'} icon="cart" block onClick={add}>
      {chosen ? 'Cambiar a esta licencia' : 'Añadir al carrito'}
    </Button>
  );
}
