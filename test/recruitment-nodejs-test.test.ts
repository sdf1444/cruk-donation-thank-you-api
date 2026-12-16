import { Template } from 'aws-cdk-lib/assertions';
import * as cdk from 'aws-cdk-lib';
import * as RecruitmentNodejsTest from '../lib/recruitment-nodejs-test-stack';

test('Empty Stack', () => {
    const app = new cdk.App();
    // WHEN
    const stack = new RecruitmentNodejsTest.RecruitmentNodejsTestStack(app, 'MyTestStack');
    // THEN
    expect(Template.fromStack(stack).toJSON().Resources ?? {}).toEqual({});
});
