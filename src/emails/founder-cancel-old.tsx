import { Text, Section, Button } from '@react-email/components';
import EmailLayout, { MAGENTA, PINK } from './email-layout';

interface FounderCancelOldEmailProps {
  fullName: string;
}

/**
 * Fundador que ainda tem a assinatura recorrente antiga: sem a API da Hotmart,
 * quem cancela a renovação é o próprio comprador. O vitalício já está ativo e
 * não depende disso.
 */
export default function FounderCancelOldEmail({ fullName }: FounderCancelOldEmailProps) {
  const firstName = fullName.trim().split(' ')[0] || 'Creator';
  return (
    <EmailLayout preview="Cancele a renovação da sua assinatura antiga para não ser cobrado de novo">
      <Text style={eyebrow}>Ação necessária</Text>
      <Text style={heading}>{firstName}, cancele sua assinatura antiga</Text>

      <Text style={body}>
        Seu <strong>Acesso Vitalício</strong> já está ativo. Mas você ainda tem uma assinatura recorrente
        da POPline Creators na Hotmart, e ela <strong>continua renovando automaticamente</strong>.
        Para não ser cobrado(a) de novo, cancele a renovação dela.
      </Text>

      <Section style={card}>
        <Text style={stepsTitle}>Como cancelar</Text>
        <Text style={step}><strong>1.</strong> Acesse <strong>consumer.hotmart.com</strong> com o e-mail da sua compra.</Text>
        <Text style={step}><strong>2.</strong> Vá em <strong>Minhas compras → Assinaturas</strong>.</Text>
        <Text style={step}><strong>3.</strong> Abra a assinatura <strong>POPline Creators</strong> e clique em <strong>Cancelar assinatura</strong>.</Text>
      </Section>

      <Button href="https://consumer.hotmart.com/purchase" style={button}>
        Cancelar na Hotmart →
      </Button>

      <Text style={help}>
        Cancelar a assinatura antiga não afeta o seu Acesso Vitalício: ele continua ativo para sempre.
        Se tiver qualquer dúvida, chame o time na Comunidade VIP.
      </Text>

      <Text style={signature}>Abraço,<br />Rodrigo — POPline Creators</Text>
    </EmailLayout>
  );
}

const eyebrow: React.CSSProperties = {
  margin: '0 0 8px',
  fontSize: '12px',
  color: '#c2185b',
  textTransform: 'uppercase',
  letterSpacing: '1px',
  fontWeight: 700,
};

const heading: React.CSSProperties = {
  margin: '0 0 20px',
  fontSize: '24px',
  fontWeight: 700,
  color: '#111118',
  lineHeight: '1.3',
};

const body: React.CSSProperties = {
  margin: '0 0 20px',
  fontSize: '15px',
  color: '#444455',
  lineHeight: '1.7',
};

const card: React.CSSProperties = {
  backgroundColor: '#f4f4f7',
  borderRadius: '8px',
  padding: '20px 24px',
  marginBottom: '24px',
};

const stepsTitle: React.CSSProperties = {
  margin: '0 0 10px',
  fontSize: '16px',
  fontWeight: 700,
  color: '#111118',
};

const step: React.CSSProperties = {
  margin: '0 0 8px',
  fontSize: '15px',
  color: '#444455',
  lineHeight: '1.6',
};

const button: React.CSSProperties = {
  display: 'inline-block',
  padding: '13px 28px',
  fontSize: '15px',
  fontWeight: 600,
  color: '#ffffff',
  background: `linear-gradient(135deg, ${MAGENTA}, ${PINK})`,
  borderRadius: '8px',
  textDecoration: 'none',
};

const help: React.CSSProperties = {
  margin: '24px 0 0',
  fontSize: '13px',
  color: '#888899',
  lineHeight: '1.6',
};

const signature: React.CSSProperties = {
  margin: '28px 0 0',
  fontSize: '15px',
  color: '#444455',
  lineHeight: '1.6',
};
