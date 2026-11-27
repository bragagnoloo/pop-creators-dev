import { Text, Section, Button, Link } from '@react-email/components';
import EmailLayout, { MAGENTA, PINK } from './email-layout';

/**
 * Assinatura recorrente que o comprador tinha antes do vitalício:
 * 'cancelled' = cancelamos pela API da Hotmart; 'manual' = ele precisa cancelar.
 */
export type FounderOldSubscription = 'cancelled' | 'manual' | null;

interface FounderWelcomeEmailProps {
  fullName: string;
  communityUrl: string;
  oldSubscription: FounderOldSubscription;
}

const GOLD = '#b8860b';

export default function FounderWelcomeEmail({
  fullName,
  communityUrl,
  oldSubscription,
}: FounderWelcomeEmailProps) {
  const firstName = fullName.trim().split(' ')[0] || 'Creator';
  return (
    <EmailLayout preview="Você agora é Membro Fundador da POPline Creators">
      <Text style={eyebrow}>Membro Fundador</Text>
      <Text style={heading}>Bem-vindo(a) aos Fundadores, {firstName}!</Text>

      <Text style={body}>
        Seu <strong>Acesso Vitalício</strong> está ativo. Você faz parte do grupo fundador da
        POPline Creators e não paga mais mensalidade.
      </Text>

      <Section style={card}>
        <Text style={cardLabel}>Seus benefícios de fundador</Text>
        <Text style={item}>✦ Acesso vitalício à plataforma, sem mensalidade</Text>
        <Text style={item}>✦ Tag dourada de Fundador no seu perfil e no ranking</Text>
        <Text style={item}>✦ +500 pontos no ranking</Text>
        <Text style={item}>✦ Consultoria de 30 minutos com o time POPline</Text>
      </Section>

      <Text style={stepsTitle}>Como agendar sua consultoria</Text>
      <Text style={body}>
        Entre na <Link href={communityUrl} style={link}>Comunidade VIP no WhatsApp</Link> e chame
        o time POPline. A gente combina com você o melhor horário para a sua consultoria de 30 minutos
        sobre produção de conteúdo.
      </Text>

      {oldSubscription === 'cancelled' && (
        <Section style={notice}>
          <Text style={noticeText}>
            Você tinha uma assinatura recorrente ativa. Já cancelamos a renovação dela na Hotmart:
            não haverá novas cobranças.
          </Text>
        </Section>
      )}
      {oldSubscription === 'manual' && (
        <Section style={notice}>
          <Text style={noticeText}>
            <strong>Importante:</strong> você tinha uma assinatura recorrente ativa. Para não ser cobrado(a)
            de novo, cancele a renovação dela em{' '}
            <Link href="https://consumer.hotmart.com/purchase" style={link}>Minhas compras na Hotmart</Link>{' '}
            (ou na Kiwify, se você assinou por lá). Se precisar de ajuda, chame o time na Comunidade VIP.
          </Text>
        </Section>
      )}

      <Button href="https://poplinecreators.com.br/dashboard" style={button}>
        Acessar a plataforma →
      </Button>

      <Text style={signature}>Abraço,<br />Rodrigo — POPline Creators</Text>
    </EmailLayout>
  );
}

const eyebrow: React.CSSProperties = {
  margin: '0 0 8px',
  fontSize: '12px',
  color: GOLD,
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
  backgroundColor: '#fdf8e8',
  border: '1px solid #ecd9a0',
  borderRadius: '8px',
  padding: '20px 24px',
  marginBottom: '24px',
};

const cardLabel: React.CSSProperties = {
  margin: '0 0 10px',
  fontSize: '11px',
  color: GOLD,
  fontWeight: 700,
  textTransform: 'uppercase',
  letterSpacing: '0.8px',
};

const item: React.CSSProperties = {
  margin: '0 0 6px',
  fontSize: '15px',
  color: '#111118',
  lineHeight: '1.5',
};

const stepsTitle: React.CSSProperties = {
  margin: '0 0 10px',
  fontSize: '16px',
  fontWeight: 700,
  color: '#111118',
};

const notice: React.CSSProperties = {
  backgroundColor: '#f4f4f7',
  borderRadius: '8px',
  padding: '14px 18px',
  marginBottom: '24px',
};

const noticeText: React.CSSProperties = {
  margin: 0,
  fontSize: '14px',
  color: '#444455',
  lineHeight: '1.6',
};

const link: React.CSSProperties = {
  color: PINK,
  textDecoration: 'underline',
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

const signature: React.CSSProperties = {
  margin: '28px 0 0',
  fontSize: '15px',
  color: '#444455',
  lineHeight: '1.6',
};
