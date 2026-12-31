import { useSelector } from 'react-redux';

import GroupCreateForm from './group-create-form';
import ErrorBoundary from './error-boundary';
import { SignInRequired } from './sign-in-required';

export default function GroupCreate() {
  const authenticated = useSelector((state) => state.authenticated);

  if (!authenticated) {
    return <SignInRequired />;
  }

  return (
    <div className="box">
      <ErrorBoundary>
        <div className="box-header-timeline" role="heading">
          Create a group
        </div>
        <div className="box-body">
          <GroupCreateForm />
        </div>
      </ErrorBoundary>
    </div>
  );
}
