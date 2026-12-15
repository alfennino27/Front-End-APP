import NavigationBar from '../Components/Navbar/NavigationBar';
import Etalase from '../Components/Katalog/Etalase';
import { Helmet } from 'react-helmet-async';

const EtalasePage = () => (
  <>
    <Helmet><title>Etalase Landing Page - KLF Apps</title></Helmet>
    <NavigationBar />
    <Etalase />
  </>
);

export default EtalasePage;
