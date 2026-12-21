import NavigationBar from '../Components/Navbar/NavigationBar';
import KalkulatorHpp from '../Components/KalkulatorHpp/KalkulatorHpp';
import { Helmet } from 'react-helmet-async';

const KalkulatorHppPage = () => (
  <>
    <Helmet><title>Kalkulator HPP - KLF Apps</title></Helmet>
    <NavigationBar />
    <KalkulatorHpp />
  </>
);

export default KalkulatorHppPage;
