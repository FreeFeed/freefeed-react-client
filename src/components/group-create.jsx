import { connect } from 'react-redux';

import { createGroup, resetGroupCreateForm } from '../redux/action-creators';
import GroupCreateForm from './group-create-form';
import ErrorBoundary from './error-boundary';
import { SignInRequired } from './sign-in-required';

const GroupCreate = (props) => {
  if (!props.authenticated) {
    return <SignInRequired />;
  }

  return (
    <div className="box">
      <ErrorBoundary>
        <div className="box-header-timeline" role="heading">
          Create a group
        </div>
        <div className="box-body">
          <GroupCreateForm
            createGroup={props.createGroup}
            resetGroupCreateForm={props.resetGroupCreateForm}
            {...props.groupCreateForm}
          />
        </div>
      </ErrorBoundary>
    </div>
  );
};

function mapStateToProps(state) {
  return { authenticated: state.authenticated, groupCreateForm: state.groupCreateForm };
}

function mapDispatchToProps(dispatch) {
  return {
    createGroup: (...args) => dispatch(createGroup(...args)),
    resetGroupCreateForm: (...args) => dispatch(resetGroupCreateForm(...args)),
  };
}

export default connect(mapStateToProps, mapDispatchToProps)(GroupCreate);
