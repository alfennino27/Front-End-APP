import NavigationBar from '../Components/Navbar/NavigationBar';
import Marketing from '../Components/Marketing/Marketing';
import { Helmet } from 'react-helmet-async';

const MarketingPage = () => (
  <>
    <Helmet>
      <title>Marketing - KLF Apps</title>
    </Helmet>

    <NavigationBar />
    <Marketing />
  </>
);

export default MarketingPage;
