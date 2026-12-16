import { BrokerSessionPanel } from '../components/BrokerSessionPanel';

const PATHS = {
  status: '/broker/dhan/status?env=live',
  login: '/broker/dhan/login',
  logout: '/broker/dhan/logout',
  credentials: '/broker/dhan/credentials',
};

const FIELDS = [
  { name: 'client_id', label: 'Client ID', numeric: true },
  { name: 'pin', label: 'PIN', numeric: true, secret: true },
];

export default function DhanAccount() {
  return (
    <BrokerSessionPanel
      broker="Dhan"
      purpose="Live market data"
      paths={PATHS}
      fields={FIELDS}
      savedClientId={(status) => status.client_id}
      logoutWarning="Live prices stop until you log in to Dhan again."
    />
  );
}
