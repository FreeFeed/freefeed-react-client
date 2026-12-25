/* global CONFIG */
import { useCallback } from 'react';
import { useSelector, useDispatch } from 'react-redux';
import * as _ from 'lodash-es';

import { Helmet } from 'react-helmet';
import { Link, useNouter } from '../services/nouter';
import { updateGroupPicture } from '../redux/action-creators';
import { initialAsyncState } from '../redux/async-helpers';
import { PictureEditForm } from './settings/forms/profile-picture';
import GroupSettingsForm from './group-settings-form';
import { SignInRequired } from './sign-in-required';
import settingsStyles from './settings/settings.module.scss';

export default function GroupSettings() {
  const {
    params: { userName: username },
  } = useNouter();
  const dispatch = useDispatch();
  const authenticated = useSelector((state) => state.authenticated);
  const userId = useSelector((state) => state.user.id);
  const group = useSelector((state) => _.find(state.users, { username }));
  const loadStatus = useSelector(
    (state) => state.getUserInfoStatuses[username] || initialAsyncState,
  );
  const pictureStatus = useSelector(
    (state) => state.updateGroupPictureStatuses[username] || initialAsyncState,
  );
  const pictureUpdate = useCallback(
    (file) => dispatch(updateGroupPicture(username, file)),
    [dispatch, username],
  );
  if (!authenticated) {
    return <SignInRequired />;
  }
  if (!group && loadStatus.loading) {
    return (
      <Layout username={username}>
        <p>Loading...</p>
      </Layout>
    );
  }
  if (loadStatus.error) {
    return (
      <Layout username={username}>
        <p className="alert alert-danger">Loading error: {loadStatus.errorText}</p>
      </Layout>
    );
  }
  const amIAdmin = Boolean(group?.administrators?.includes(userId));
  if (!amIAdmin) {
    return (
      <Layout username={username}>
        <p className="alert alert-danger">You aren&#x2019;t an administrator of this group</p>
      </Layout>
    );
  }

  return (
    <Layout username={username}>
      <section className={settingsStyles.formSection}>
        <h3>
          Group: <Link to={`/${username}`}>{username}</Link>
        </h3>
      </section>

      <section className={settingsStyles.formSection}>
        <PictureEditForm
          pictureURL={group.profilePictureLargeUrl}
          pictureStatus={pictureStatus}
          onUpdate={pictureUpdate}
        />
      </section>

      <GroupSettingsForm username={username} />
    </Layout>
  );
}

function Layout({ username, children }) {
  return (
    <div className="box">
      <Helmet title={`'${username}' group settings - ${CONFIG.siteTitle}`} defer={false} />
      <div className="box-header-timeline" role="heading">
        Group settings
      </div>
      <div className="box-body">{children}</div>
    </div>
  );
}
