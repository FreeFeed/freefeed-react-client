/* global CONFIG */
import { useEffect, useMemo, useState, useCallback } from 'react';
import { useField, useForm } from 'react-final-form-hooks';
import { useSelector, useDispatch } from 'react-redux';

import { createGroup, resetGroupCreateForm } from '../redux/action-creators';
import { Link } from '../services/nouter';
import { INVALID, screenNameProblem, usernameProblem } from '../utils/name-length';
import { Throbber } from './throbber';
import { NameInput, ScreenNameHint, UsernameHint, nameGroupClass } from './name-fields';
import GroupFeedTypePicker from './group-feed-type-picker';

export default function GroupCreateForm() {
  const dispatch = useDispatch();
  const { status, groupUrl, errorMessage } = useSelector((state) => state.groupCreateForm);

  const [privacy, setPrivacy] = useState(initialPrivacy);
  const updatePrivacy = useCallback((flags) => setPrivacy((p) => ({ ...p, ...flags })), []);

  const form = useForm(
    useMemo(
      () => ({ validate, initialValues, onSubmit: onSubmit(privacy, dispatch) }),
      [dispatch, privacy],
    ),
  );

  const username = useField('username', form.form);
  const screenName = useField('screenName', form.form);
  const description = useField('description', form.form);

  useEffect(() => () => dispatch(resetGroupCreateForm()), [dispatch]);

  if (status === 'success') {
    return (
      <div className="alert alert-info" role="alert">
        Group has been created. <Link to={groupUrl}>Go to the group page »</Link>
      </div>
    );
  }

  return (
    <form onSubmit={form.handleSubmit}>
      <div className={nameGroupClass(username)}>
        <label htmlFor="username-input">Username:</label>
        <NameInput
          field={username}
          id="username-input"
          className="form-control"
          aria-describedby="username-hint"
        />
        <UsernameHint field={username} isGroup id="username-hint" />
      </div>

      <div className={nameGroupClass(screenName)}>
        <label htmlFor="screenname-input">Display name:</label>
        <NameInput
          field={screenName}
          id="screenname-input"
          className="form-control"
          aria-describedby="screenname-hint"
        />
        <ScreenNameHint field={screenName} id="screenname-hint" />
        {screenName.meta.error === SCREEN_NAME_REQUIRED && (
          <p className="help-block">
            The username is too long to be used as the display name, please enter one.
          </p>
        )}
      </div>

      <div className="form-group">
        <label htmlFor="description-input">Description:</label>
        <textarea
          id="description-input"
          className="form-control"
          maxLength={CONFIG.maxLength.description}
          {...description.input}
        />
      </div>

      <GroupFeedTypePicker {...privacy} updateGroupPrivacySettings={updatePrivacy} />

      <p>
        <button
          className="btn btn-default"
          type="submit"
          disabled={status === 'loading' || form.hasValidationErrors}
        >
          Create
        </button>
        {status === 'loading' && (
          <span className="settings-throbber">
            <Throbber />
          </span>
        )}
      </p>

      {status === 'error' && (
        <div className="alert alert-danger" role="alert">
          {errorMessage}
        </div>
      )}
    </form>
  );
}

const initialValues = { username: '', screenName: '', description: '' };
const initialPrivacy = { isPrivate: '0', isProtected: '0', isRestricted: '0' };

const SCREEN_NAME_REQUIRED = 'screen-name-required';

function validate(values) {
  const errors = {};
  errors.username = usernameProblem(values.username, true);
  if (values.screenName.trim() !== '') {
    errors.screenName = screenNameProblem(values.screenName);
  } else if (screenNameProblem(values.username) === INVALID) {
    // The server uses the username as the display name if the latter is empty,
    // but the group username can be longer than the display name
    errors.screenName = SCREEN_NAME_REQUIRED;
  }
  return errors;
}

function onSubmit(privacy, dispatch) {
  return (values) => {
    dispatch(
      createGroup({
        username: values.username.trim(),
        screenName: values.screenName.trim(),
        description: values.description,
        ...privacy,
      }),
    );
  };
}
