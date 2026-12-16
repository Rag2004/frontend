import { BrokerSessionPanel } from '../components/BrokerSessionPanel';

const PATHS = {
  status: '/broker/kotak/status',
  login: '/broker/kotak/generate-session',
  logout: '/broker/kotak/logout',
  credentials: '/broker/kotak/credentials',
};

const FIELDS = [
  { name: 'client_id', label: 'Client code (UCC)' },
  { name: 'mobile', label: 'Mobile number', numeric: true },
  { name: 'mpin', label: 'MPIN', numeric: true, secret: true },
  { name: 'access_token', label: 'API access token', secret: true },
];

export default function KotakAccount() {
  return (
    <BrokerSessionPanel
      broker="Kotak Neo"
      purpose="Live orders and positions"
      paths={PATHS}
      fields={FIELDS}
      logoutWarning="The desk cannot place or exit Kotak orders until you log in again."
    />
  );
}
