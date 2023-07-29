import { useParams } from 'react-router-dom';

const Page = () => {
  const { id } = useParams();

  console.log(`id`, id);

  return <div>{id}</div>;
};

export default Page;
