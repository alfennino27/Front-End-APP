import NavigationBar from '../Components/Navbar/NavigationBar';
import KontakDesainer from '../Components/KontakDesainer/KontakDesainer';
import { Helmet } from 'react-helmet-async';

const KontakDesainerPage = () => (
  <>
    <Helmet><title>Kontak Desainer - KLF Apps</title></Helmet>
    <NavigationBar />
    <KontakDesainer />
  </>
);

export default KontakDesainerPage;
